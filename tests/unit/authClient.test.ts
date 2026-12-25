import { describe, expect, it } from "vitest";
import { isPasswordFailure, safeNextPath, sessionErrorMessage } from "@/lib/authClient";

describe("safeNextPath", () => {
  it("only allows dashboard paths", () => {
    expect(safeNextPath("/dashboard/alerts")).toBe("/dashboard/alerts");
    expect(safeNextPath("/dashboard")).toBe("/dashboard");
    expect(safeNextPath("https://evil.example/")).toBe("/dashboard");
    expect(safeNextPath("//evil.example")).toBe("/dashboard");
    expect(safeNextPath("/login")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});

describe("sessionErrorMessage", () => {
  it("explains closed sign-ups in plain words", () => {
    expect(sessionErrorMessage("signup_closed")).toMatch(/closed/i);
    expect(sessionErrorMessage("email_not_allowed")).toMatch(/access list/i);
    expect(sessionErrorMessage("something_else")).toMatch(/session/i);
  });
});

describe("isPasswordFailure", () => {
  it("is true for password rejections", () => {
    expect(isPasswordFailure({ code: "auth/wrong-password" })).toBe(true);
  });
  it("is false for anything else", () => {
    expect(isPasswordFailure({ code: "auth/network-request-failed" })).toBe(false);
    expect(isPasswordFailure("auth/wrong-password")).toBe(false);
    expect(isPasswordFailure(null)).toBe(false);
  });
});
