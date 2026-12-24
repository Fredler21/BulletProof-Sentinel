import { afterEach, describe, expect, it } from "vitest";
import {
  assertPublicHttpUrl,
  isBlockedHostname,
  isPrivateIp,
  UnsafeUrlError,
} from "@/lib/server/urlSafety";

describe("isPrivateIp", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "192.168.0.1",
    "172.16.5.5",
    "172.31.255.255",
    "169.254.169.254",
    "0.0.0.0",
    "100.64.1.1",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
  ])("blocks %s", (ip) => {
    expect(isPrivateIp(ip)).toBe(true);
  });

  it.each(["1.1.1.1", "8.8.8.8", "93.184.216.34", "2606:4700::1111"])(
    "allows %s",
    (ip) => {
      expect(isPrivateIp(ip)).toBe(false);
    },
  );
});

describe("isBlockedHostname", () => {
  it.each(["localhost", "metadata", "metadata.google.internal", "db", "app.local", "box.internal"])(
    "blocks %s",
    (h) => {
      expect(isBlockedHostname(h)).toBe(true);
    },
  );
  it.each(["example.com", "api.example.org", "1.1.1.1"])("allows %s", (h) => {
    expect(isBlockedHostname(h)).toBe(false);
  });
});

describe("assertPublicHttpUrl", () => {
  it.each([
    "http://127.0.0.1:3000",
    "http://169.254.169.254/latest/meta-data/",
    "http://localhost/admin",
    "http://[::1]/",
    "http://10.0.0.5/",
    "ftp://example.com/",
    "https://user:pw@1.1.1.1/",
    "javascript:alert(1)",
    "",
  ])("rejects %s", async (raw) => {
    await expect(assertPublicHttpUrl(raw)).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it("accepts a public IP literal and defaults to https", async () => {
    const url = await assertPublicHttpUrl("1.1.1.1");
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("1.1.1.1");
  });

  it("keeps an explicit http scheme on a public host", async () => {
    const url = await assertPublicHttpUrl("http://1.1.1.1/path");
    expect(url.protocol).toBe("http:");
    expect(url.pathname).toBe("/path");
  });
});

describe("SENTINEL_SCAN_ALLOW_LOOPBACK test hook", () => {
  afterEach(() => {
    delete process.env.SENTINEL_SCAN_ALLOW_LOOPBACK;
    process.env.SENTINEL_FAKE_FIREBASE = "1";
    delete process.env.VERCEL;
  });

  it("is off by default", async () => {
    await expect(assertPublicHttpUrl("http://127.0.0.1:3150/")).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it("allows exactly 127.0.0.1 with the fake active", async () => {
    process.env.SENTINEL_SCAN_ALLOW_LOOPBACK = "1";
    const url = await assertPublicHttpUrl("http://127.0.0.1:3150/wp-login.php", { scanTarget: true });
    expect(url.hostname).toBe("127.0.0.1");
  });

  it("only applies to scan targets, never to webhooks or quick checks", async () => {
    process.env.SENTINEL_SCAN_ALLOW_LOOPBACK = "1";
    await expect(assertPublicHttpUrl("http://127.0.0.1:3150/hook")).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it.each(["http://127.0.0.2/", "http://[::1]/", "http://localhost/", "http://10.0.0.1/", "http://169.254.169.254/"])(
    "still rejects %s with the hook on",
    async (raw) => {
      process.env.SENTINEL_SCAN_ALLOW_LOOPBACK = "1";
      await expect(assertPublicHttpUrl(raw)).rejects.toBeInstanceOf(UnsafeUrlError);
    },
  );

  it("is ignored outside fake mode", async () => {
    process.env.SENTINEL_SCAN_ALLOW_LOOPBACK = "1";
    process.env.SENTINEL_FAKE_FIREBASE = "0";
    await expect(assertPublicHttpUrl("http://127.0.0.1/")).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  it("is ignored on Vercel even with the fake flag set", async () => {
    process.env.SENTINEL_SCAN_ALLOW_LOOPBACK = "1";
    process.env.VERCEL = "1";
    await expect(assertPublicHttpUrl("http://127.0.0.1/")).rejects.toBeInstanceOf(UnsafeUrlError);
  });
});
