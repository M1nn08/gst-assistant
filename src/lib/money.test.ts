import { describe, expect, it } from "vitest";
import { formatPaise, paiseToRupeeString, parseRupeesInput, rupeesToPaise } from "@/lib/money";

describe("rupeesToPaise", () => {
  it("converts without floating-point drift", () => {
    expect(rupeesToPaise(1180.5)).toBe(118050);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(1.005)).toBe(101);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(-0.4)).toBe(-40);
  });
  it("rejects non-finite numbers", () => {
    expect(() => rupeesToPaise(Number.NaN)).toThrow();
  });
});

describe("parseRupeesInput", () => {
  it("accepts typed amounts with commas and the rupee sign", () => {
    expect(parseRupeesInput("1,18,050.50")).toBe(11805050);
    expect(parseRupeesInput("₹ 1180.5")).toBe(118050);
    expect(parseRupeesInput("Rs. 99")).toBe(9900);
    expect(parseRupeesInput("-0.40")).toBe(-40);
    expect(parseRupeesInput("  ")).toBeNull();
  });
  it("rejects anything that is not an amount", () => {
    expect(() => parseRupeesInput("12.345")).toThrow();
    expect(() => parseRupeesInput("abc")).toThrow();
    expect(() => parseRupeesInput("1e5")).toThrow();
  });
});

describe("formatting", () => {
  it("formats paise for display and forms", () => {
    expect(formatPaise(11805050)).toBe("₹1,18,050.50");
    expect(formatPaise(null)).toBe("—");
    expect(paiseToRupeeString(118050)).toBe("1180.50");
    expect(paiseToRupeeString(-40)).toBe("-0.40");
    expect(paiseToRupeeString(5)).toBe("0.05");
  });
});
