import { describe, expect, it } from "vitest";
import { gstinCheckChar, gstinProblem, isValidGstin, normalizeGstin, stateCodeOf } from "@/lib/gstin";

describe("GSTIN validation", () => {
  it("accepts well-formed GSTINs with a correct check character", () => {
    expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true);
    expect(isValidGstin("29AAGCB7383J1Z4")).toBe(true);
  });

  it("rejects a wrong check character", () => {
    expect(gstinProblem("27AAPFU0939F1ZW")).toBe("checksum");
  });

  it("ignores spaces, hyphens and lower case", () => {
    expect(normalizeGstin(" 27aapfu0939f1zv ")).toBe("27AAPFU0939F1ZV");
    expect(isValidGstin("27 aapfu 0939 f1zv")).toBe(true);
  });

  it("explains what is wrong", () => {
    expect(gstinProblem("27AAPFU0939F1Z")).toBe("length");
    expect(gstinProblem("27AAPFU0939F1XV")).toBe("pattern"); // 14th character must be Z
    expect(gstinProblem("AAAAPFU0939F1ZV")).toBe("pattern");
    expect(gstinProblem("00AAPFU0939F1ZV")).toBe("state");
  });

  it("computes the check character from the first 14 characters", () => {
    expect(gstinCheckChar("27AAPFU0939F1Z")).toBe("V");
  });

  it("reads the state code", () => {
    expect(stateCodeOf("27aapfu0939f1zv")).toBe("27");
  });
});
