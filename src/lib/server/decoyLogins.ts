import { NextResponse, type NextRequest } from "next/server";
import { decoyReturnPath } from "@/lib/honeypotPaths";
import { isIpBlocked } from "@/lib/server/blocklist";
import { recordSecurityEvent } from "@/lib/server/events";
import { isStealthMode } from "@/lib/server/honeypotMode";
import { triggerTrap } from "@/lib/server/honeypots";
import { pickTaunt } from "@/lib/server/honeypotTaunts";
import { isSentinelOperator } from "@/lib/server/operator";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";

/**
 * Decoy login pages are plain HTML documents served by route handlers, not
 * React pages. A real WordPress or phpMyAdmin login carries no framework
 * payload, no utility classes and no router tree, and nothing in these
 * documents may name the product. Each decoy accepts its own form post on
 * its public path and bounces back with the error the real thing shows.
 */
export interface DecoyLogin {
  /** Internal trap path every hit is recorded against. */
  trapPath: string;
  /** Public path the visitor is sent back to when the referer is unusable. */
  publicPath: string;
  /** Form field names that may carry the username and the password. */
  userFields: string[];
  passFields: string[];
  /** Other form fields worth keeping in the event metadata. */
  extraFields?: string[];
  /** Headers added in playful mode. Stealth mode always answers like PHP. */
  playful: Record<string, string>;
  /** The document to serve. */
  render: (view: { error: boolean; taunt: string | null }) => string;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

const HTML = "text/html; charset=UTF-8";

const BLOCKED_PAGE = `<!DOCTYPE html>
<html>
<head><title>403 Forbidden</title></head>
<body>
<center><h1>403 Forbidden</h1></center>
<hr><center>nginx</center>
</body>
</html>
`;

function responseHeaders(d: DecoyLogin, contentType?: string): Headers {
  const h = new Headers();
  if (contentType) h.set("content-type", contentType);
  h.set("cache-control", "no-store");
  h.set("x-robots-tag", "noindex, nofollow");
  if (isStealthMode()) {
    h.set("x-powered-by", "PHP/7.4.33");
  } else {
    h.set("x-sentinel-trap", "1");
    for (const [k, v] of Object.entries(d.playful)) h.set(k, v);
  }
  return h;
}

/** GET: record the visit (unless an operator is looking) and serve the page. */
export async function decoyLoginPage(req: NextRequest, d: DecoyLogin): Promise<Response> {
  const ip = getRequestIp(req);
  if (await isIpBlocked(ip)) {
    return new Response(BLOCKED_PAGE, { status: 403, headers: responseHeaders(d, HTML) });
  }
  if (!(await isSentinelOperator())) {
    await triggerTrap(d.trapPath, { ip, userAgent: getRequestUserAgent(req), method: "GET" });
  }
  const error = req.nextUrl.searchParams.get("err") === "1";
  const taunt = error && !isStealthMode() ? pickTaunt(ip) : null;
  return new Response(d.render({ error, taunt }), { status: 200, headers: responseHeaders(d, HTML) });
}

/** POST: record the credential attempt and bounce back with the error banner. */
export async function decoyCredentialPost(req: NextRequest, d: DecoyLogin): Promise<Response> {
  const ip = getRequestIp(req);
  const userAgent = getRequestUserAgent(req);
  let username = "";
  let password = "";
  const extra: Record<string, string> = {};
  try {
    const form = await req.formData();
    const pick = (names: string[]): string => {
      for (const n of names) {
        const v = form.get(n);
        if (typeof v === "string" && v) return v.slice(0, 200);
      }
      return "";
    };
    username = pick(d.userFields);
    password = pick(d.passFields);
    for (const n of d.extraFields ?? []) {
      const v = form.get(n);
      if (typeof v === "string") extra[n] = v.slice(0, 40);
    }
  } catch {
    /* a malformed body is still an attempt */
  }

  if (!(await isSentinelOperator())) {
    await triggerTrap(d.trapPath, { ip, userAgent, method: "POST" });
    await recordSecurityEvent({
      type: "honeypot.credentials",
      severity: "high",
      message: `Credential attempt on ${d.publicPath}: ${username || "(empty)"} / ${
        password ? "***" : "(empty)"
      }`,
      ip,
      userAgent,
      // The trap path, like every other hit on this decoy: the honeypot detail
      // page lists a trap's events by route, and the scanner rule counts one
      // decoy as one path. The brute force title reads metadata.publicPath.
      route: d.trapPath,
      metadata: {
        username,
        passwordLength: password.length,
        publicPath: d.publicPath,
        trapPath: d.trapPath,
        ...extra,
      },
    });
  }

  const back = decoyReturnPath(req.headers, d.publicPath);
  const res = NextResponse.redirect(new URL(`${back}?err=1`, req.url), { status: 303 });
  responseHeaders(d).forEach((v, k) => res.headers.set(k, v));
  return res;
}

const SYSTEM_FONT =
  '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif';

export const WP_LOGIN: DecoyLogin = {
  trapPath: "/honeypot/wp-login",
  publicPath: "/wp-login.php",
  userFields: ["log", "user_login", "username"],
  passFields: ["pwd", "user_pass", "password"],
  playful: {
    "x-sentinel-notice": "This isn't WordPress. It's WordTrap. Patent pending.",
    "x-powered-by": "WordPress 4.2 (lying)",
  },
  render: ({ error, taunt }) => `<!DOCTYPE html>
<html lang="en-US">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Log In &lsaquo; WordPress</title>
<style>
html{background:#f1f1f1}
body{margin:0;font:400 13px/1.4 ${SYSTEM_FONT};color:#3c434a}
#login{width:320px;padding:8% 0 0;margin:auto}
h1{text-align:center;margin:0 0 24px}
h1 a{display:inline-block;width:84px;height:84px;border-radius:50%;background:#21759b;color:#fff;font-size:40px;font-weight:700;line-height:84px;text-decoration:none}
#login_error,.message{border-left:4px solid #d63638;padding:12px;margin:0 0 20px;background:#fff;box-shadow:0 1px 1px 0 rgba(0,0,0,.1)}
.message{border-left-color:#dba617}
#login_error a{color:#2271b1}
form{background:#fff;border:1px solid #c3c4c7;box-shadow:0 1px 3px rgba(0,0,0,.04);padding:26px 24px;margin:0 0 20px}
p{margin:0 0 16px}
label{display:block;font-size:14px;line-height:1.5;margin-bottom:3px}
.input{font-size:24px;width:100%;box-sizing:border-box;padding:3px 5px;margin:2px 0 0;border:1px solid #8c8f94;border-radius:4px;background:#fbfbfb}
.forgetmenot{float:left;font-size:12px;margin:4px 0 0}
.submit{text-align:right}
.button{background:#2271b1;border:1px solid #2271b1;color:#fff;border-radius:3px;font-size:13px;min-height:32px;padding:0 12px;cursor:pointer}
#nav,#backtoblog{font-size:13px;padding:0 24px;margin:0 0 8px}
#nav a,#backtoblog a{color:#50575e;text-decoration:none}
</style>
</head>
<body class="login login-action-login wp-core-ui locale-en-us">
<div id="login">
<h1><a href="/" title="Powered by WordPress">W</a></h1>
${
  error
    ? '<div id="login_error"><strong>Error:</strong> The password you entered is incorrect. <a href="/wp-login.php?action=lostpassword">Lost your password?</a></div>'
    : ""
}${taunt ? `<p class="message">${escapeHtml(taunt)}</p>` : ""}
<form name="loginform" id="loginform" action="/wp-login.php" method="post">
<p><label for="user_login">Username or Email Address</label><input type="text" name="log" id="user_login" class="input" value="" size="20" autocapitalize="off" autocomplete="username"></p>
<p><label for="user_pass">Password</label><input type="password" name="pwd" id="user_pass" class="input" value="" size="20" autocomplete="current-password"></p>
<p class="forgetmenot"><label for="rememberme"><input name="rememberme" type="checkbox" id="rememberme" value="forever"> Remember Me</label></p>
<p class="submit"><input type="submit" name="wp-submit" id="wp-submit" class="button button-primary button-large" value="Log In"><input type="hidden" name="redirect_to" value="/wp-admin/"><input type="hidden" name="testcookie" value="1"></p>
</form>
<p id="nav"><a href="/wp-login.php?action=lostpassword">Lost your password?</a></p>
<p id="backtoblog"><a href="/">&larr; Go to Site</a></p>
</div>
</body>
</html>
`,
};

export const ADMIN_LOGIN: DecoyLogin = {
  trapPath: "/honeypot/admin",
  publicPath: "/admin",
  userFields: ["username", "log", "user", "email"],
  passFields: ["password", "pwd", "pass"],
  playful: {
    "x-sentinel-notice": "Bro. We have your IP framed on the office wall now.",
    "x-powered-by": "Hopes, dreams, and your packet captures",
  },
  render: ({ error, taunt }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Admin Login</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1120;color:#cbd5e1;font:14px/1.5 ${SYSTEM_FONT}}
.card{width:100%;max-width:360px;margin:16px;background:#111a2e;border:1px solid #1f2a44;border-radius:6px;padding:28px;box-sizing:border-box}
h1{margin:0;font-size:18px;font-weight:600;color:#fff}
.sub{margin:4px 0 0;font-size:12px;color:#94a3b8}
.error{margin-top:14px;padding:8px 12px;border:1px solid #7f1d1d;background:#2a1215;color:#fca5a5;border-radius:4px;font-size:12px}
.note{margin-top:10px;padding:8px 12px;border:1px solid #78350f;background:#2a1f0e;color:#fcd34d;border-radius:4px;font-size:12px}
label{display:block;margin-top:14px;font-size:12px;color:#94a3b8}
input{width:100%;box-sizing:border-box;margin-top:4px;padding:8px 10px;border:1px solid #334155;border-radius:4px;background:#0b1120;color:#e2e8f0;font-size:14px}
button{width:100%;margin-top:18px;padding:9px;border:0;border-radius:4px;background:#e2e8f0;color:#0f172a;font-size:14px;font-weight:600;cursor:pointer}
</style>
</head>
<body>
<div class="card">
<h1>Admin Console</h1>
<p class="sub">Restricted access.</p>
${error ? '<div class="error">Invalid credentials.</div>' : ""}${
    taunt ? `<div class="note">${escapeHtml(taunt)}</div>` : ""
  }
<form action="/admin" method="post">
<label>Username<input type="text" name="username" autocomplete="username"></label>
<label>Password<input type="password" name="password" autocomplete="current-password"></label>
<button type="submit">Sign in</button>
</form>
</div>
</body>
</html>
`,
};

export const PHPMYADMIN_LOGIN: DecoyLogin = {
  trapPath: "/honeypot/phpmyadmin",
  publicPath: "/phpmyadmin",
  userFields: ["pma_username", "username"],
  passFields: ["pma_password", "password"],
  extraFields: ["server"],
  playful: {
    "x-sentinel-notice": "This isn't phpMyAdmin. The only table here is the one you just sat at.",
  },
  render: ({ error, taunt }) => `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="same-origin">
<title>phpMyAdmin</title>
<style>
body{margin:0;background:#f5f5f5;color:#444;font:13px/1.5 ${SYSTEM_FONT}}
#page_content{width:100%;max-width:440px;margin:80px auto 0;background:#fff;border:1px solid #ddd;box-shadow:0 1px 2px rgba(0,0,0,.05)}
.header{background:#f3f3f3;border-bottom:1px solid #ddd;padding:16px 20px;text-align:center}
.logo{display:inline-block;width:56px;height:56px;line-height:56px;border-radius:50%;background:#f89406;color:#fff;font-size:22px;font-weight:700;margin-bottom:8px}
h1{margin:0;font-size:20px;font-weight:400;color:#235a81}
.body{padding:20px 24px}
.error{margin:0 0 16px;padding:8px 12px;border:1px solid #c00;background:#ffe6e6;color:#a00;font-size:12px}
.notice{margin:0 0 16px;padding:8px 12px;border:1px solid #e6c300;background:#fffbe6;color:#7a6400;font-size:12px}
fieldset{border:1px solid #ddd;border-radius:3px;padding:12px 16px;margin:0}
legend{padding:0 4px}
label{display:block;margin-bottom:12px}
label span{display:block;margin-bottom:4px}
input[type=text],input[type=password],select{width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #aaa;border-radius:2px;background:#fff;font-size:13px}
.buttons{text-align:right;margin-top:16px}
input[type=submit]{padding:6px 16px;border:1px solid #235a81;border-radius:2px;background:#235a81;color:#fff;font-size:13px;cursor:pointer}
.footer{background:#f3f3f3;border-top:1px solid #ddd;padding:8px 20px;text-align:center;font-size:11px;color:#888}
</style>
</head>
<body>
<div id="page_content">
<div class="header"><div class="logo">pma</div><h1>Welcome to phpMyAdmin</h1></div>
<div class="body">
${error ? '<div class="error">#1045 Cannot log in to the MySQL server</div>' : ""}${
    taunt ? `<div class="notice">${escapeHtml(taunt)}</div>` : ""
  }
<form method="post" id="login_form" action="/phpmyadmin/index.php" name="login_form" autocomplete="off">
<fieldset>
<legend>Log in</legend>
<label><span>Username:</span><input type="text" name="pma_username" id="input_username" value="" size="24"></label>
<label><span>Password:</span><input type="password" name="pma_password" id="input_password" value="" size="24"></label>
<label><span>Server Choice:</span><select name="server" id="select_server"><option value="1">localhost</option></select></label>
</fieldset>
<input type="hidden" name="target" value="index.php">
<input type="hidden" name="token" value="a3f9c1e7b2d84c5f9e0a1b2c3d4e5f60">
<div class="buttons"><input value="Go" type="submit" id="input_go"></div>
</form>
</div>
<div class="footer">phpMyAdmin 4.9.11</div>
</div>
</body>
</html>
`,
};
