/**
 * Minimal XML-RPC request reader for the fake xmlrpc.php decoy.
 *
 * Attackers brute force WordPress through XML-RPC because one request can
 * carry hundreds of login attempts (system.multicall). We only need the
 * method name and the first two string parameters, so this is a handful of
 * regular expressions rather than an XML parser: nothing an attacker sends
 * can make it throw or allocate more than the request body already did.
 */

export interface XmlRpcCall {
  method: string | null;
  username: string | null;
  password: string | null;
  /** True when the request wrapped its calls in system.multicall. */
  multicall: boolean;
  /** How many inner calls a multicall carried (1 for a plain call). */
  callCount: number;
}

/** Methods whose first two parameters are username and password. */
export const CREDENTIAL_METHODS: ReadonlySet<string> = new Set([
  "wp.getUsersBlogs",
  "wp.getProfile",
  "wp.getPosts",
  "wp.getUsers",
  "wp.getOptions",
  "metaWeblog.getUsersBlogs",
  "metaWeblog.getRecentPosts",
  "blogger.getUsersBlogs",
  "blogger.getUserInfo",
]);

const MAX_BODY = 256 * 1024;

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n) || 63))
    .replace(/&amp;/g, "&");
}

function readMethodName(xml: string): string | null {
  const m = xml.match(/<methodName>\s*([^<]{1,120}?)\s*<\/methodName>/i);
  return m ? m[1].trim() : null;
}

function readStrings(xml: string, max: number): string[] {
  const out: string[] = [];
  const re = /<string>([^<]{0,200})<\/string>/gi;
  let m: RegExpExecArray | null;
  while (out.length < max && (m = re.exec(xml))) {
    out.push(decodeEntities(m[1]));
  }
  return out;
}

/**
 * Reads the method and credential parameters out of an XML-RPC body.
 * Garbage, empty or oversized input yields a call with null fields.
 */
export function parseXmlRpcCall(body: string): XmlRpcCall {
  const xml = (body ?? "").slice(0, MAX_BODY);
  const empty: XmlRpcCall = { method: null, username: null, password: null, multicall: false, callCount: 0 };
  if (!/<methodCall/i.test(xml)) return empty;

  const outer = readMethodName(xml);
  if (!outer) return empty;

  if (outer === "system.multicall") {
    // Each inner call is a struct with methodName and params members. We
    // take the first one: that is enough to prove what the client wanted.
    const inner = xml.match(/<name>\s*methodName\s*<\/name>\s*<value>\s*(?:<string>)?\s*([^<]{1,120}?)\s*(?:<\/string>)?\s*<\/value>/i);
    const callCount = (xml.match(/<name>\s*methodName\s*<\/name>/gi) ?? []).length;
    const innerMethod = inner ? inner[1].trim() : null;
    const paramsStart = inner ? xml.indexOf("<name>params</name>", inner.index ?? 0) : -1;
    const strings = paramsStart >= 0 ? readStrings(xml.slice(paramsStart), 2) : [];
    const creds = innerMethod && CREDENTIAL_METHODS.has(innerMethod);
    return {
      method: innerMethod,
      username: creds ? strings[0] ?? null : null,
      password: creds ? strings[1] ?? null : null,
      multicall: true,
      callCount: Math.max(callCount, innerMethod ? 1 : 0),
    };
  }

  const paramsStart = xml.search(/<params>/i);
  const strings = paramsStart >= 0 ? readStrings(xml.slice(paramsStart), 3) : [];
  const creds = CREDENTIAL_METHODS.has(outer);
  // wp.* methods take (blog_id, username, password); blogger/metaWeblog
  // (appkey, username, password) for getUsersBlogs. In both shapes the last
  // two strings are the credentials when three were sent.
  const pair = strings.length >= 3 ? strings.slice(1, 3) : strings.slice(0, 2);
  return {
    method: outer,
    username: creds ? pair[0] ?? null : null,
    password: creds ? pair[1] ?? null : null,
    multicall: false,
    callCount: 1,
  };
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** A WordPress style fault response. */
export function xmlRpcFault(code: number, message: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    "<methodResponse>\n  <fault>\n    <value>\n      <struct>\n" +
    "        <member>\n          <name>faultCode</name>\n" +
    `          <value><int>${code}</int></value>\n        </member>\n` +
    "        <member>\n          <name>faultString</name>\n" +
    `          <value><string>${escapeXml(message)}</string></value>\n        </member>\n` +
    "      </struct>\n    </value>\n  </fault>\n</methodResponse>\n"
  );
}
