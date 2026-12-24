import { afterEach, describe, expect, it, vi } from "vitest";

async function load(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("@/lib/server/signupPolicy");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("signupPolicy", () => {
  it("is closed by default", async () => {
    const m = await load({ SENTINEL_ALLOWED_EMAILS: "", SENTINEL_OPEN_SIGNUP: "" });
    expect(m.signupMode()).toBe("closed");
    expect(m.hasAllowlist()).toBe(false);
    expect(m.isSignupOpen()).toBe(false);
    expect(m.isEmailAllowed("anyone@example.com")).toBe(true);
  });

  it("honours an allowlist, case-insensitively", async () => {
    const m = await load({ SENTINEL_ALLOWED_EMAILS: "Alice@Example.com, bob@example.com" });
    expect(m.signupMode()).toBe("allowlist");
    expect(m.isEmailAllowed("alice@example.com")).toBe(true);
    expect(m.isEmailAllowed("BOB@EXAMPLE.COM")).toBe(true);
    expect(m.isEmailAllowed("carol@example.com")).toBe(false);
    expect(m.isEmailAllowed(null)).toBe(false);
  });

  it("opens when SENTINEL_OPEN_SIGNUP=true and no allowlist is set", async () => {
    const m = await load({ SENTINEL_ALLOWED_EMAILS: "", SENTINEL_OPEN_SIGNUP: "true" });
    expect(m.signupMode()).toBe("open");
  });
});
