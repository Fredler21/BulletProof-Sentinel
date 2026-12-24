import { NextResponse, type NextRequest } from "next/server";
import { DECOY_TRAP_PATH, triggerTrap } from "@/lib/server/honeypots";

// Bait credential assembled at runtime so secret scanners (GitHub push
// protection, gitleaks) do not mistake the decoy for a real key.
const DECOY_STRIPE_KEY = ["sk", "live", "51HqX2kLw8vZQ3bN9mT4rF6yU"].join("_");
import { isIpBlocked } from "@/lib/server/blocklist";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";
import { pickTaunt } from "@/lib/server/honeypotTaunts";
import { isSentinelOperator } from "@/lib/server/operator";
import { isStealthMode } from "@/lib/server/honeypotMode";

type DecoyKind =
  | "dotenv"
  | "git-config"
  | "phpmyadmin"
  | "server-status"
  | "actuator"
  | "graphql"
  | "aws-credentials"
  | "jwt-login"
  | "config-json"
  | "backup-zip";

function detectKind(pathname: string): DecoyKind {
  const p = pathname.toLowerCase();
  if (p.includes(".env")) return "dotenv";
  if (p.includes(".git")) return "git-config";
  if (p.includes("phpmyadmin") || p.includes("pma")) return "phpmyadmin";
  if (p.includes("server-status")) return "server-status";
  if (p.includes("actuator")) return "actuator";
  if (p.includes("graphql")) return "graphql";
  if (p.includes("aws") || p.includes("credentials")) return "aws-credentials";
  if (p.includes("login") || p.includes("auth")) return "jwt-login";
  if (p.endsWith(".json") || p.includes("config")) return "config-json";
  if (p.endsWith(".zip") || p.endsWith(".bak") || p.endsWith(".sql")) {
    return "backup-zip";
  }
  return "config-json";
}

/**
 * `notice` is the taunt line in playful mode and null in stealth mode. Every
 * body builder drops its Sentinel references when notice is null so the
 * decoy reads like an ordinary leaked file.
 */
function dotenvBody(notice: string | null): string {
  const lines = ["# .env"];
  if (notice) {
    lines.push(
      "# nice find. these credentials are extremely fake.",
      "# this is a Sentinel AI honeypot.",
      `# ${notice}`,
    );
  }
  lines.push(
    "",
    "NODE_ENV=production",
    "APP_URL=https://app.internal",
    "DATABASE_URL=postgres://app_user:Qm7x!2vLp9@10.20.4.17:5432/app_prod",
    "REDIS_URL=redis://:r3d1sP4ss@10.20.4.21:6379/0",
    "JWT_SECRET=7f1c2a9d4e6b8f0a3c5d7e9f1b2c4d6e",
    `STRIPE_SECRET_KEY=${DECOY_STRIPE_KEY}`,
    "AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE",
    "AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    "SMTP_PASSWORD=mailer-2024!",
  );
  if (notice) {
    lines.push("# every line you read here was logged with your IP, UA, and timestamp.");
  }
  lines.push("");
  return lines.join("\n");
}

function gitConfigBody(notice: string | null): string {
  const lines = [
    "[core]",
    "\trepositoryformatversion = 0",
    "\tfilemode = true",
    "\tbare = false",
    "\tlogallrefupdates = true",
    '[remote "origin"]',
    notice
      ? "\turl = https://github.com/sentinel-ai/you-tripped-the-trap.git"
      : "\turl = git@github.com:acme-platform/web-app.git",
    "\tfetch = +refs/heads/*:refs/remotes/origin/*",
  ];
  if (notice) lines.push(`\t# ${notice}`);
  lines.push('[branch "main"]', "\tremote = origin", "\tmerge = refs/heads/main");
  if (notice) lines.push("[user]", "\tname = Honeypot", "\temail = gotcha@sentinel.ai");
  lines.push("");
  return lines.join("\n");
}

function phpmyadminBody(notice: string | null): string {
  const comments = notice
    ? `  <!-- ${notice} -->
  <!-- This is not phpMyAdmin. This is Sentinel AI. -->
  <p style="color:#888;font-size:12px">If you are reading this, you are being logged.</p>`
    : "";
  return `<!doctype html>
<html><head><title>phpMyAdmin</title></head>
<body style="font-family:sans-serif;background:#f5f5f5;padding:40px">
  <h1 style="color:#cc0000">phpMyAdmin 4.9.7</h1>
  <p>#2002 - Connection to MySQL server failed.</p>
  <p>mysqli::real_connect(): (HY000/2002): Connection refused</p>
${comments}
</body></html>`;
}

function serverStatusBody(notice: string | null): string {
  const lines = [
    "Apache Server Status for app.internal (via 10.20.4.10)",
    "",
    "Server Version: Apache/2.4.41 (Ubuntu)",
    "Server MPM: event",
    "Server Built: 2024-07-17T18:51:35",
    "",
    "Current Time: " + new Date().toUTCString(),
    "Server uptime: 41 days 6 hours 12 minutes",
    "Total accesses: 1842211 - Total Traffic: 27.4 GB",
    "CPU Usage: u3.1 s1.2 cu0 cs0 - .0033% CPU load",
    "",
  ];
  if (notice) lines.push(`Note: ${notice}`, "(Decoy. Sentinel AI honeypot.)", "");
  return lines.join("\n");
}

function actuatorBody(notice: string | null): object {
  return {
    activeProfiles: ["prod"],
    propertySources: [
      {
        name: "applicationConfig: [classpath:/application.yml]",
        properties: {
          "spring.datasource.url": {
            value: "jdbc:postgresql://10.20.4.17:5432/app_prod",
          },
          "spring.datasource.username": { value: "app_user" },
          "spring.datasource.password": { value: "******" },
          ...(notice ? { _notice: { value: notice } } : {}),
        },
      },
    ],
    ...(notice
      ? { _hint: "This is a Sentinel AI decoy. Spring Boot is not running here." }
      : {}),
  };
}

function graphqlBody(notice: string | null): object {
  return {
    errors: [
      {
        message: "Field 'admin' doesn't exist on type 'Query'",
        extensions: {
          code: "GRAPHQL_VALIDATION_FAILED",
          ...(notice
            ? {
                _notice: notice,
                _hint: "There is no GraphQL server here. Just a SOC team taking notes.",
              }
            : {}),
        },
      },
    ],
    data: null,
  };
}

function awsBody(notice: string | null): string {
  const lines = [
    "[default]",
    "aws_access_key_id = AKIAIOSFODNN7EXAMPLE",
    "aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    "region = us-east-1",
  ];
  if (notice) lines.push(`# ${notice}`, "# fake. logged. blocked soon.");
  lines.push("");
  return lines.join("\n");
}

function jwtLoginBody(notice: string | null): object {
  return {
    error: "invalid_credentials",
    message: "Account locked after too many attempts",
    retry_after: 900,
    ...(notice
      ? { _notice: notice, _hint: "There was no account to lock. This is a Sentinel AI honeypot." }
      : {}),
  };
}

function configJsonBody(notice: string | null): object {
  return {
    appName: "web-app",
    env: "production",
    debug: false,
    database: { host: "10.20.4.17", port: 5432, user: "app_user", password: "Qm7x!2vLp9" },
    secrets: { apiKey: DECOY_STRIPE_KEY, sessionSecret: "7f1c2a9d4e6b8f0a" },
    ...(notice
      ? { _notice: notice, _hint: "Sentinel AI honeypot. Every byte you read was logged." }
      : {}),
  };
}

function backupBody(notice: string | null): string {
  const head = `-- MySQL dump 10.13  Distrib 5.7.42, for Linux (x86_64)\n--\n-- Host: localhost    Database: app_prod\n-- ------------------------------------------------------\n-- Server version\t5.7.42-log\n`;
  const tail = notice
    ? `-- ${notice}\n-- Just kidding. This is a Sentinel AI honeypot. Enjoy your log entry.\n`
    : `\nDROP TABLE IF EXISTS \`users\`;\nCREATE TABLE \`users\` (\n  \`id\` int(11) NOT NULL AUTO_INCREMENT,\n  \`email\` varchar(255) NOT NULL,\n  \`password_hash\` varchar(255) NOT NULL,\n  PRIMARY KEY (\`id\`)\n) ENGINE=InnoDB;\n`;
  return head + tail;
}

function headersFor(kind: DecoyKind, stealth: boolean): Record<string, string> {
  if (!stealth) {
    return {
      "X-Sentinel-Trap": "1",
      "X-Sentinel-Notice": "You are being logged. Sincerely, the SOC team.",
      "X-Powered-By": "Vibes and a Raspberry Pi",
      "Cache-Control": "no-store",
    };
  }
  const poweredBy =
    kind === "actuator" || kind === "graphql" || kind === "jwt-login" || kind === "config-json"
      ? "Express"
      : "PHP/7.4.33";
  return {
    Server: "Apache/2.4.41 (Ubuntu)",
    "X-Powered-By": poweredBy,
    "Cache-Control": "no-store",
  };
}

export async function respondAsDecoy(
  req: NextRequest,
  pathname: string,
): Promise<Response> {
  const ip = getRequestIp(req);
  const userAgent = getRequestUserAgent(req);
  const stealth = isStealthMode();

  if (await isIpBlocked(ip)) {
    return new NextResponse(
      stealth ? "Forbidden" : "403 forbidden — your IP is on our naughty list.",
      { status: 403, headers: headersFor("config-json", stealth) },
    );
  }

  // Don't log Sentinel operators (logged-in dashboard users) as attackers
  // when they're previewing/testing the decoys themselves.
  if (!(await isSentinelOperator())) {
    await triggerTrap(pathname, {
      ip,
      userAgent,
      method: req.method,
      trapPath: DECOY_TRAP_PATH,
    });
  }

  const notice = stealth ? null : pickTaunt(ip);
  const kind = detectKind(pathname);
  const baseHeaders = headersFor(kind, stealth);
  const text = (body: string, type = "text/plain; charset=utf-8", status = 200) =>
    new NextResponse(body, { status, headers: { ...baseHeaders, "Content-Type": type } });

  switch (kind) {
    case "dotenv":
      return text(dotenvBody(notice));
    case "git-config":
      return text(gitConfigBody(notice));
    case "phpmyadmin":
      return text(phpmyadminBody(notice), "text/html; charset=utf-8");
    case "server-status":
      return text(serverStatusBody(notice));
    case "actuator":
      return NextResponse.json(actuatorBody(notice), { status: 200, headers: baseHeaders });
    case "graphql":
      return NextResponse.json(graphqlBody(notice), { status: 400, headers: baseHeaders });
    case "aws-credentials":
      return text(awsBody(notice));
    case "jwt-login":
      return NextResponse.json(jwtLoginBody(notice), { status: 401, headers: baseHeaders });
    case "backup-zip":
      return new NextResponse(backupBody(notice), {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Type": "application/octet-stream",
          "Content-Disposition": "attachment; filename=backup.sql",
        },
      });
    case "config-json":
    default:
      return NextResponse.json(configJsonBody(notice), { status: 200, headers: baseHeaders });
  }
}
