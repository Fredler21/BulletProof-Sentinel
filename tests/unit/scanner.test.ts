import { describe, expect, it } from "vitest";
import {
  analyzeCertificate,
  analyzeCookies,
  analyzeCors,
  analyzeSecurityHeaders,
  parseCsp,
  type CertInfo,
} from "@/lib/server/scanner";
import type { ScanFinding } from "@/lib/types";

function titles(findings: ScanFinding[]): string[] {
  return findings.map((f) => f.title);
}

describe("parseCsp", () => {
  it("splits directives and lowercases sources", () => {
    const map = parseCsp("default-src 'self'; script-src 'SELF' https://Cdn.Example.com; img-src *");
    expect(map.get("default-src")).toEqual(["'self'"]);
    expect(map.get("script-src")).toEqual(["'self'", "https://cdn.example.com"]);
    expect(map.get("img-src")).toEqual(["*"]);
  });
});

describe("analyzeSecurityHeaders", () => {
  it("flags every missing header on an empty response", () => {
    const findings: ScanFinding[] = [];
    analyzeSecurityHeaders({}, findings);
    expect(titles(findings)).toEqual(
      expect.arrayContaining([
        "Missing Strict-Transport-Security (HSTS)",
        "Missing Content-Security-Policy",
        "Missing X-Content-Type-Options",
        "Missing clickjacking protection",
        "Missing Referrer-Policy",
        "Missing Permissions-Policy",
      ]),
    );
  });

  it("does not punish unsafe-inline that only applies to styles", () => {
    const findings: ScanFinding[] = [];
    analyzeSecurityHeaders(
      {
        "content-security-policy":
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
      },
      findings,
    );
    expect(titles(findings)).not.toContain("Weak Content-Security-Policy");
    expect(titles(findings)).not.toContain("Missing clickjacking protection");
  });

  it("flags unsafe-inline on script-src", () => {
    const findings: ScanFinding[] = [];
    analyzeSecurityHeaders(
      { "content-security-policy": "script-src 'self' 'unsafe-inline'" },
      findings,
    );
    expect(titles(findings)).toContain("Weak Content-Security-Policy");
  });

  it("accepts unsafe-inline when a nonce is also present (modern fallback pattern)", () => {
    const findings: ScanFinding[] = [];
    analyzeSecurityHeaders(
      { "content-security-policy": "script-src 'self' 'nonce-abc123' 'unsafe-inline' 'strict-dynamic'" },
      findings,
    );
    expect(titles(findings)).not.toContain("Weak Content-Security-Policy");
  });

  it("falls back to default-src when script-src is absent", () => {
    const findings: ScanFinding[] = [];
    analyzeSecurityHeaders({ "content-security-policy": "default-src 'self' 'unsafe-eval'" }, findings);
    expect(titles(findings)).toContain("Weak Content-Security-Policy");
  });
});

describe("analyzeCookies / analyzeCors", () => {
  it("reports insecure cookie attributes", () => {
    const findings: ScanFinding[] = [];
    analyzeCookies({ "set-cookie": "session=abc; Path=/" }, findings);
    expect(titles(findings)).toEqual(
      expect.arrayContaining([
        "Cookie missing Secure flag",
        "Cookie missing HttpOnly flag",
        "Cookie missing SameSite attribute",
      ]),
    );
  });

  it("treats wildcard origin with credentials as high", () => {
    const findings: ScanFinding[] = [];
    analyzeCors(
      { "access-control-allow-origin": "*", "access-control-allow-credentials": "true" },
      findings,
    );
    expect(findings[0]?.severity).toBe("high");
  });
});

describe("analyzeCertificate", () => {
  const base: CertInfo = {
    validTo: new Date(Date.now() + 90 * 86_400_000),
    issuer: "Test CA",
    protocol: "TLSv1.3",
    authorized: true,
    authorizationError: null,
  };

  it("is quiet for a healthy certificate", () => {
    const findings: ScanFinding[] = [];
    analyzeCertificate(base, findings);
    expect(findings).toHaveLength(0);
  });

  it("flags an expired certificate as critical", () => {
    const findings: ScanFinding[] = [];
    analyzeCertificate({ ...base, validTo: new Date(Date.now() - 86_400_000) }, findings);
    expect(findings[0]?.title).toBe("TLS certificate has expired");
    expect(findings[0]?.severity).toBe("critical");
  });

  it("warns when expiry is within two weeks", () => {
    const findings: ScanFinding[] = [];
    analyzeCertificate({ ...base, validTo: new Date(Date.now() + 5 * 86_400_000) }, findings);
    expect(findings[0]?.title).toBe("TLS certificate expires soon");
  });

  it("flags an untrusted chain and legacy protocols", () => {
    const findings: ScanFinding[] = [];
    analyzeCertificate({ ...base, authorized: false, authorizationError: "SELF_SIGNED" }, findings);
    expect(findings[0]?.title).toBe("TLS certificate is not trusted");

    const legacy: ScanFinding[] = [];
    analyzeCertificate({ ...base, protocol: "TLSv1" }, legacy);
    expect(legacy[0]?.title).toContain("Legacy protocol");
  });

  it("ignores a missing certificate (plain http)", () => {
    const findings: ScanFinding[] = [];
    analyzeCertificate(null, findings);
    expect(findings).toHaveLength(0);
  });
});
