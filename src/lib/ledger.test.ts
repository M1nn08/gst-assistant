import { describe, expect, it } from "vitest";
import { assertBalanced, buildJournalLines, UnbalancedEntryError, type JournalLine } from "@/lib/ledger";

const totals = (lines: JournalLine[]) => ({
  debit: lines.reduce((a, l) => a + l.debit, 0),
  credit: lines.reduce((a, l) => a + l.credit, 0),
});

describe("buildJournalLines", () => {
  it("posts an intra-state purchase", () => {
    const lines = buildJournalLines({ direction: "PURCHASE", taxableValue: 1_000_000, cgst: 90_000, sgst: 90_000, igst: 0, total: 1_180_000 });
    expect(lines).toEqual([
      { account: "PURCHASES", debit: 1_000_000, credit: 0 },
      { account: "INPUT_CGST", debit: 90_000, credit: 0 },
      { account: "INPUT_SGST", debit: 90_000, credit: 0 },
      { account: "ACCOUNTS_PAYABLE", debit: 0, credit: 1_180_000 },
    ]);
  });

  it("posts an inter-state sale", () => {
    const lines = buildJournalLines({ direction: "SALE", taxableValue: 500_000, cgst: 0, sgst: 0, igst: 90_000, total: 590_000 });
    expect(lines).toEqual([
      { account: "ACCOUNTS_RECEIVABLE", debit: 590_000, credit: 0 },
      { account: "SALES", debit: 0, credit: 500_000 },
      { account: "OUTPUT_IGST", debit: 0, credit: 90_000 },
    ]);
    expect(totals(lines).debit).toBe(totals(lines).credit);
  });

  it("adds a round-off line in the right direction", () => {
    // Purchase total rounded down by 40 paise: the supplier is owed less.
    const p = buildJournalLines({ direction: "PURCHASE", taxableValue: 84_746, cgst: 7_627, sgst: 7_627, igst: 0, total: 99_960 });
    expect(p.find((l) => l.account === "ROUND_OFF")).toEqual({ account: "ROUND_OFF", debit: 0, credit: 40 });
    // Sale total rounded up by 30 paise: extra income.
    const s = buildJournalLines({ direction: "SALE", taxableValue: 84_746, cgst: 7_627, sgst: 7_627, igst: 0, total: 100_030 });
    expect(s.find((l) => l.account === "ROUND_OFF")).toEqual({ account: "ROUND_OFF", debit: 0, credit: 30 });
    for (const lines of [p, s]) expect(totals(lines).debit).toBe(totals(lines).credit);
  });

  it("skips zero amounts (tax-free invoice)", () => {
    const lines = buildJournalLines({ direction: "PURCHASE", taxableValue: 50_000, cgst: 0, sgst: 0, igst: 0, total: 50_000 });
    expect(lines.map((l) => l.account)).toEqual(["PURCHASES", "ACCOUNTS_PAYABLE"]);
  });

  it("refuses a total more than ₹1 away from taxable value + tax", () => {
    expect(() => buildJournalLines({ direction: "PURCHASE", taxableValue: 1_000_000, cgst: 90_000, sgst: 90_000, igst: 0, total: 1_180_101 })).toThrow(UnbalancedEntryError);
  });

  it("refuses negative or fractional amounts", () => {
    expect(() => buildJournalLines({ direction: "SALE", taxableValue: -1, cgst: 0, sgst: 0, igst: 0, total: -1 })).toThrow(UnbalancedEntryError);
    expect(() => buildJournalLines({ direction: "SALE", taxableValue: 10.5, cgst: 0, sgst: 0, igst: 0, total: 10.5 })).toThrow(UnbalancedEntryError);
  });
});

describe("assertBalanced", () => {
  it("rejects unbalanced and malformed entries", () => {
    expect(() => assertBalanced([{ account: "SALES", debit: 0, credit: 100 }, { account: "ACCOUNTS_RECEIVABLE", debit: 99, credit: 0 }])).toThrow();
    expect(() => assertBalanced([{ account: "SALES", debit: 100, credit: 100 }, { account: "ACCOUNTS_RECEIVABLE", debit: 0, credit: 0 }])).toThrow();
    expect(() => assertBalanced([{ account: "SALES", debit: 0, credit: 0 }])).toThrow();
  });
});
