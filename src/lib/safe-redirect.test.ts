import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";

describe("safeNextPath (sign-in redirects)", () => {
  it("allows same-site paths", () => {
    expect(safeNextPath("/invoices?status=NEEDS_REVIEW")).toBe("/invoices?status=NEEDS_REVIEW");
  });
  it("refuses other sites and odd forms", () => {
    expect(safeNextPath("https://evil.example")).toBe("/dashboard");
    expect(safeNextPath("//evil.example")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.example")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});
