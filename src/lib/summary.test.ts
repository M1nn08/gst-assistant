import { describe, expect, it } from "vitest";
import { buildGstCsv, csvField, rowsAgreeWithLedger, summarize, type SummaryInvoiceRow } from "@/lib/summary";
import { buildJournalLines } from "@/lib/ledger";
import type { AccountTotals } from "@/lib/ledger-queries";

/** Ledger totals as the database would sum them, from posting real entries. */
function ledgerTotals(rows: SummaryInvoiceRow[]): AccountTotals[] {
  const map = new Map<string, AccountTotals>();
  for (const r of rows) {
    for (const l of buildJournalLines({ direction: r.direction, taxableValue: r.taxableValue, cgst: r.cgst, sgst: r.sgst, igst: r.igst, total: r.total })) {
      const t = map.get(l.account) ?? { account: l.account, debit: 0, credit: 0 };
      t.debit += l.debit;
      t.credit += l.credit;
      map.set(l.account, t);
    }
  }
  return [...map.values()];
}

const rows: SummaryInvoiceRow[] = [
  { invoiceDate: "2026-11-02", invoiceNumber: "S-1", direction: "SALE", partyName: "Walk-in", partyGstin: null, placeOfSupply: "27", taxableValue: 100_000, cgst: 9_000, sgst: 9_000, igst: 0, total: 118_000 },
  { invoiceDate: "2026-11-05", invoiceNumber: "S-2", direction: "SALE", partyName: "Goa Retail", partyGstin: "30AAAAA0000A1Z5", placeOfSupply: "30", taxableValue: 50_000, cgst: 0, sgst: 0, igst: 9_000, total: 59_000 },
  { invoiceDate: "2026-11-09", invoiceNumber: "P-1", direction: "PURCHASE", partyName: "Sharma, \"Wholesale\"", partyGstin: "27AABCU9603R1ZN", placeOfSupply: "27", taxableValue: 80_000, cgst: 2_000, sgst: 2_000, igst: 0, total: 84_000 },
  { invoiceDate: "2026-11-30", invoiceNumber: "P-2", direction: "PURCHASE", partyName: "=HYPERLINK(\"x\")", partyGstin: null, placeOfSupply: "27", taxableValue: 10_000, cgst: 250, sgst: 250, igst: 0, total: 10_500 },
];

describe("summarize", () => {
  it("computes sales, purchases, output tax, input tax and net from ledger totals", () => {
    const s = summarize(ledgerTotals(rows));
    expect(s).toMatchObject({
      salesTaxable: 150_000,
      purchasesTaxable: 90_000,
      outputCgst: 9_000,
      outputSgst: 9_000,
      outputIgst: 9_000,
      inputCgst: 2_250,
      inputSgst: 2_250,
      inputIgst: 0,
      outputTax: 27_000,
      inputTax: 4_500,
      netTax: 22_500,
    });
    expect(rowsAgreeWithLedger(rows, s)).toBe(true);
  });

  it("reports a negative net when input credit is larger (carry forward)", () => {
    expect(summarize(ledgerTotals([rows[2]])).netTax).toBe(-4_000);
  });

  it("is all zeros for an empty month", () => {
    expect(summarize([]).netTax).toBe(0);
  });

  it("detects when invoice rows and the ledger disagree", () => {
    const s = summarize(ledgerTotals(rows));
    expect(rowsAgreeWithLedger(rows.slice(1), s)).toBe(false);
  });
});

describe("CSV", () => {
  it("quotes every field and doubles inner quotes", () => {
    expect(csvField('Sharma, "Wholesale"')).toBe('"Sharma, ""Wholesale"""');
    expect(csvField(null)).toBe('""');
  });

  it("neutralises spreadsheet formulas in text but keeps negative amounts", () => {
    expect(csvField("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvField("-0.40", { text: false })).toBe('"-0.40"');
  });

  it("builds a file Excel opens correctly, with exact amounts", () => {
    const csv = buildGstCsv("2026-11", rows, summarize(ledgerTotals(rows)));
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toContain('"Invoice date","Invoice number"');
    expect(lines[1]).toBe('"2026-11-02","S-1","Sale","Walk-in","","27","1000.00","90.00","90.00","0.00","1180.00"');
    expect(lines[3]).toContain('"Sharma, ""Wholesale"""');
    expect(lines[4]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Net GST (output − input, estimate)","225.00"');
    expect(csv).toContain("Not a GST return");
  });
});
