import { describe, expect, it } from "vitest";
import {
  checkDate,
  checkDirection,
  checkGrandTotal,
  checkLineSums,
  checkLineTax,
  checkRates,
  checkRequired,
  checkTaxSplit,
  hasErrors,
  runAllChecks,
  todayInIndia,
  type CheckContext,
} from "@/lib/checks";
import { business, KA_SUPPLIER, OWN_GSTIN, purchase } from "../../tests/fixtures";

const ctx = (overrides: Partial<CheckContext> = {}): CheckContext => ({
  business,
  direction: "PURCHASE",
  uncertainFields: [],
  today: "2026-12-19",
  ...overrides,
});
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe("runAllChecks", () => {
  it("passes a correct intra-state purchase", () => {
    expect(runAllChecks(purchase(), ctx())).toEqual([]);
  });

  it("passes a correct inter-state purchase with IGST", () => {
    const d = purchase({ supplierGstin: KA_SUPPLIER, cgst: 0, sgst: 0, igst: 180_000 });
    expect(runAllChecks(d, ctx())).toEqual([]);
  });

  it("blocks approval when the AI marked fields as unclear", () => {
    const issues = runAllChecks(purchase(), ctx({ uncertainFields: ["total"] }));
    expect(hasErrors(issues)).toBe(true);
    expect(codes(issues)).toContain("uncertain");
  });

  it("refuses credit notes for now", () => {
    expect(codes(runAllChecks(purchase({ documentType: "CREDIT_NOTE" }), ctx()))).toContain("unsupported_document");
  });

  it("flags malformed GSTINs", () => {
    const issues = runAllChecks(purchase({ supplierGstin: "27AABCU9603R1ZX" }), ctx());
    expect(issues.find((i) => i.code === "gstin_format")?.field).toBe("supplierGstin");
  });

  it("flags negative amounts", () => {
    expect(codes(runAllChecks(purchase({ cgst: -1 }), ctx()))).toContain("negative");
  });

  it("flags a bill of supply that charges tax", () => {
    expect(codes(runAllChecks(purchase({ documentType: "BILL_OF_SUPPLY" }), ctx()))).toContain("bill_of_supply_tax");
  });
});

describe("required fields", () => {
  it("needs number, date, taxable value, total and a supplier", () => {
    const issues = checkRequired(
      purchase({ invoiceNumber: null, invoiceDate: null, taxableValue: null, total: null, supplierName: null, supplierGstin: null }),
      "PURCHASE",
    );
    expect(issues.map((i) => i.field).sort()).toEqual(["invoiceDate", "invoiceNumber", "supplierGstin", "supplierName", "taxableValue", "total"]);
  });
  it("needs the supplier GSTIN on a purchase that charges GST", () => {
    expect(checkRequired(purchase({ supplierGstin: null }), "PURCHASE").map((i) => i.field)).toEqual(["supplierGstin"]);
  });
  it("allows an unregistered supplier when no GST is charged", () => {
    expect(checkRequired(purchase({ supplierGstin: null, cgst: 0, sgst: 0 }), "PURCHASE")).toEqual([]);
  });
});

describe("direction", () => {
  it("requires a direction", () => {
    expect(codes(checkDirection(purchase(), ctx({ direction: null })))).toEqual(["direction"]);
  });
  it("rejects a sale whose supplier is someone else", () => {
    expect(checkDirection(purchase(), ctx({ direction: "SALE" }))).toHaveLength(1);
  });
  it("accepts a sale issued by the business", () => {
    const sale = purchase({ supplierGstin: OWN_GSTIN, buyerGstin: null });
    expect(checkDirection(sale, ctx({ direction: "SALE" }))).toEqual([]);
  });
});

describe("totals", () => {
  it("accepts a total within ₹1 of the sum", () => {
    expect(checkGrandTotal(purchase({ total: 1_180_100 }))).toEqual([]);
    expect(checkGrandTotal(purchase({ total: 1_179_900 }))).toEqual([]);
  });
  it("rejects a total more than ₹1 off", () => {
    const [issue] = checkGrandTotal(purchase({ total: 1_180_101 }));
    expect(issue.message).toContain("₹11,800.00");
    expect(issue.message).toContain("₹11,801.01");
  });
  it("uses a printed round-off exactly", () => {
    expect(checkGrandTotal(purchase({ total: 1_180_000 - 40, roundOff: -40 }))).toEqual([]);
    expect(checkGrandTotal(purchase({ total: 1_180_000, roundOff: -40 }))).toHaveLength(1);
  });
  it("checks line items against the invoice totals", () => {
    expect(codes(checkLineSums(purchase({ taxableValue: 1_100_000 })))).toEqual(["line_sum"]);
    expect(codes(checkLineSums(purchase({ cgst: 100_000 })))).toEqual(["line_tax_sum"]);
  });
  it("skips the line sum when a line amount is unknown", () => {
    const d = purchase();
    d.lines[0].taxableValue = null;
    d.lines[0].taxAmount = null;
    expect(checkLineSums(d)).toEqual([]);
  });
  it("warns when there are no line items", () => {
    expect(checkLineSums(purchase({ lines: [] }))[0]).toMatchObject({ code: "no_lines", severity: "warning" });
  });
});

describe("tax split", () => {
  it("expects CGST + SGST within a state", () => {
    expect(checkTaxSplit(purchase(), ctx())).toEqual([]);
    expect(codes(checkTaxSplit(purchase({ cgst: 0, sgst: 0, igst: 180_000 }), ctx()))).toEqual(["tax_split"]);
  });
  it("expects IGST across states", () => {
    expect(codes(checkTaxSplit(purchase({ supplierGstin: KA_SUPPLIER }), ctx()))).toEqual(["tax_split"]);
  });
  it("uses the printed place of supply when present", () => {
    // Karnataka supplier delivering in Karnataka: CGST+SGST is right even for a Maharashtra buyer.
    const d = purchase({ supplierGstin: KA_SUPPLIER, placeOfSupply: "29" });
    expect(checkTaxSplit(d, ctx())).toEqual([]);
  });
  it("warns when a sale's place of supply is assumed", () => {
    const sale = purchase({ supplierGstin: OWN_GSTIN, buyerGstin: null });
    expect(checkTaxSplit(sale, ctx({ direction: "SALE" }))[0]).toMatchObject({ code: "place_of_supply", severity: "warning" });
  });
  it("skips tax-free invoices", () => {
    expect(checkTaxSplit(purchase({ cgst: 0, sgst: 0, igst: 0 }), ctx())).toEqual([]);
  });
});

describe("line tax and rates", () => {
  it("warns when line tax doesn't match the rate", () => {
    const d = purchase();
    d.lines[0].taxAmount = 60_000;
    expect(checkLineTax(d)[0]).toMatchObject({ code: "line_tax", severity: "warning" });
  });
  it("warns on 12% after 22 Sep 2025 but not before", () => {
    const after = purchase({ invoiceDate: "2025-10-01" });
    after.lines[0].taxRate = 12;
    expect(codes(checkRates(after))).toEqual(["tax_rate"]);
    const before = purchase({ invoiceDate: "2025-09-01" });
    before.lines[0].taxRate = 12;
    expect(checkRates(before)).toEqual([]);
  });
  it("warns on unusual rates", () => {
    const d = purchase();
    d.lines[0].taxRate = 17;
    expect(checkRates(d)).toHaveLength(1);
  });
});

describe("dates", () => {
  it("rejects future dates and warns on very old ones", () => {
    expect(checkDate(purchase({ invoiceDate: "2026-12-20" }), "2026-12-19")[0].severity).toBe("error");
    expect(checkDate(purchase({ invoiceDate: "2025-06-18" }), "2026-12-19")[0].severity).toBe("warning");
    expect(checkDate(purchase({ invoiceDate: "2025-06-19" }), "2026-12-19")).toEqual([]);
  });
  it("uses the Indian calendar date", () => {
    expect(todayInIndia(new Date("2026-12-18T19:00:00Z"))).toBe("2026-12-19");
    expect(todayInIndia(new Date("2026-12-18T18:00:00Z"))).toBe("2026-12-18");
  });
});
