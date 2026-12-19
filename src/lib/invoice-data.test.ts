import { describe, expect, it } from "vitest";
import { approvedKeyFor, fromExtraction, inferDirection, parseIsoDate, parsePlaceOfSupply } from "@/lib/invoice-data";
import { extracted, KA_SUPPLIER, OWN_GSTIN } from "../../tests/fixtures";

describe("fromExtraction", () => {
  it("converts rupees to paise and keeps nulls as nulls", () => {
    const d = fromExtraction(extracted({ cgst: null, roundOff: -0.4 }));
    expect(d.taxableValue).toBe(1_000_000);
    expect(d.total).toBe(1_180_000);
    expect(d.cgst).toBeNull();
    expect(d.roundOff).toBe(-40);
    expect(d.lines[0]).toMatchObject({ unitPrice: 60_000, taxableValue: 600_000, taxAmount: 108_000 });
    expect(d.placeOfSupply).toBe("27");
  });
  it("normalizes GSTINs but keeps malformed ones for the checks to flag", () => {
    const d = fromExtraction(extracted({ supplierGstin: " 29aagcb7383j1z4 ", buyerGstin: "NOT-A-GSTIN" }));
    expect(d.supplierGstin).toBe(KA_SUPPLIER);
    expect(d.buyerGstin).toBe("NOTAGSTIN");
  });
  it("drops dates that are not real calendar dates", () => {
    expect(fromExtraction(extracted({ invoiceDate: "2026-02-30" })).invoiceDate).toBeNull();
    expect(fromExtraction(extracted({ invoiceDate: "15/11/2026" })).invoiceDate).toBeNull();
  });
  it("turns blank strings into null", () => {
    expect(fromExtraction(extracted({ invoiceNumber: "  " })).invoiceNumber).toBeNull();
  });
});

describe("helpers", () => {
  it("parses place of supply in common printed forms", () => {
    expect(parsePlaceOfSupply("27-Maharashtra")).toBe("27");
    expect(parsePlaceOfSupply("Karnataka (29)")).toBe("29");
    expect(parsePlaceOfSupply("Tamil Nadu")).toBe("33");
    expect(parsePlaceOfSupply("Atlantis")).toBeNull();
  });
  it("validates ISO dates", () => {
    expect(parseIsoDate("2024-02-29")).toBe("2024-02-29");
    expect(parseIsoDate("2025-02-29")).toBeNull();
  });
  it("infers purchase or sale from the business's GSTIN", () => {
    expect(inferDirection({ supplierGstin: KA_SUPPLIER, buyerGstin: OWN_GSTIN }, OWN_GSTIN)).toBe("PURCHASE");
    expect(inferDirection({ supplierGstin: OWN_GSTIN, buyerGstin: null }, OWN_GSTIN)).toBe("SALE");
    expect(inferDirection({ supplierGstin: KA_SUPPLIER, buyerGstin: null }, OWN_GSTIN)).toBeNull();
    expect(inferDirection({ supplierGstin: OWN_GSTIN, buyerGstin: OWN_GSTIN }, OWN_GSTIN)).toBeNull();
  });
  it("builds the same duplicate key regardless of spacing and case", () => {
    expect(approvedKeyFor("b1", KA_SUPPLIER, null, " inv 101 ")).toBe(approvedKeyFor("b1", KA_SUPPLIER, "x", "INV101"));
    expect(approvedKeyFor("b1", null, "Sharma Traders", "1")).toBe("b1:name:sharma traders:1");
  });
});
