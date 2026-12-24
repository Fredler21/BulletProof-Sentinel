import { describe, expect, it } from "vitest";
import { safeNextPath, sessionErrorMessage } from "@/lib/authClient";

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
