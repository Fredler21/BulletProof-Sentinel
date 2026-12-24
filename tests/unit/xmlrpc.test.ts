import { describe, expect, it } from "vitest";
import { parseXmlRpcCall, xmlRpcFault } from "@/lib/server/xmlrpc";

const call = (method: string, params: string[]): string =>
  `<?xml version="1.0"?><methodCall><methodName>${method}</methodName><params>` +
  params.map((p) => `<param><value><string>${p}</string></value></param>`).join("") +
  `</params></methodCall>`;

describe("parseXmlRpcCall", () => {
  it("reads username and password from wp.getUsersBlogs", () => {
    const c = parseXmlRpcCall(call("wp.getUsersBlogs", ["admin", "hunter2"]));
    expect(c.method).toBe("wp.getUsersBlogs");
    expect(c.username).toBe("admin");
    expect(c.password).toBe("hunter2");
    expect(c.multicall).toBe(false);
    expect(c.callCount).toBe(1);
  });

  it("skips the blog id on three parameter wp methods", () => {
    const c = parseXmlRpcCall(call("wp.getProfile", ["1", "editor", "s3cret"]));
    expect(c.username).toBe("editor");
    expect(c.password).toBe("s3cret");
  });

  it("decodes entities in credentials", () => {
    const c = parseXmlRpcCall(call("wp.getUsersBlogs", ["a&amp;b", "p&lt;w&gt;"]));
    expect(c.username).toBe("a&b");
    expect(c.password).toBe("p<w>");
  });

  it("takes the first inner call of a system.multicall", () => {
    const xml =
      `<methodCall><methodName>system.multicall</methodName><params><param><value><array><data>` +
      `<value><struct><member><name>methodName</name><value><string>wp.getUsersBlogs</string></value></member>` +
      `<member><name>params</name><value><array><data><value><string>root</string></value><value><string>toor</string></value></data></array></value></member></struct></value>` +
      `<value><struct><member><name>methodName</name><value><string>wp.getUsersBlogs</string></value></member>` +
      `<member><name>params</name><value><array><data><value><string>root</string></value><value><string>123456</string></value></data></array></value></member></struct></value>` +
      `</data></array></value></param></params></methodCall>`;
    const c = parseXmlRpcCall(xml);
    expect(c.multicall).toBe(true);
    expect(c.method).toBe("wp.getUsersBlogs");
    expect(c.username).toBe("root");
    expect(c.password).toBe("toor");
    expect(c.callCount).toBe(2);
  });

  it("does not treat parameters of non credential methods as credentials", () => {
    const c = parseXmlRpcCall(call("demo.sayHello", ["hello", "world"]));
    expect(c.method).toBe("demo.sayHello");
    expect(c.username).toBeNull();
    expect(c.password).toBeNull();
  });

  it("returns nulls for garbage, empty and non XML-RPC input", () => {
    for (const body of ["", "not xml", "<html></html>", "<methodCall></methodCall>", "\u0000\u0001"]) {
      const c = parseXmlRpcCall(body);
      expect(c.method).toBeNull();
      expect(c.username).toBeNull();
      expect(c.password).toBeNull();
    }
  });

  it("never throws on oversized bodies", () => {
    const big = call("wp.getUsersBlogs", ["a".repeat(100_000), "b".repeat(100_000)]);
    expect(() => parseXmlRpcCall(big + "<string>".repeat(50_000))).not.toThrow();
  });
});

describe("xmlRpcFault", () => {
  it("renders a WordPress style fault and escapes the message", () => {
    const xml = xmlRpcFault(403, "Incorrect <username> & password.");
    expect(xml).toContain("<name>faultCode</name>");
    expect(xml).toContain("<int>403</int>");
    expect(xml).toContain("Incorrect &lt;username&gt; &amp; password.");
  });
});
