import "server-only";
import { prisma } from "@/lib/db";
import { accountTotals } from "@/lib/ledger-queries";
import { monthRange } from "@/lib/months";
import { rowsAgreeWithLedger, summarize, type GstSummary, type SummaryInvoiceRow } from "@/lib/summary";

export type MonthlySummary = {
  month: string;
  summary: GstSummary;
  rows: SummaryInvoiceRow[];
  /** True when the invoice-wise rows add up to the ledger totals. */
  agrees: boolean;
};

/**
 * Summary for one month ("YYYY-MM"), or null for a malformed month.
 * Only invoices with a posted journal entry (approved after review) count;
 * the month is the journal entry's date, which is the invoice date.
 */
export async function monthlySummary(businessId: string, month: string): Promise<MonthlySummary | null> {
  const range = monthRange(month);
  if (!range) return null;
  const [totals, invoices] = await Promise.all([
    accountTotals(businessId, range),
    prisma.invoice.findMany({
      where: { businessId, status: "APPROVED", journalEntry: { date: { gte: range.start, lt: range.end } } },
      orderBy: [{ invoiceDate: "asc" }, { invoiceNumber: "asc" }],
      select: {
        direction: true, invoiceNumber: true, invoiceDate: true, placeOfSupply: true,
        supplierName: true, supplierGstin: true, buyerName: true, buyerGstin: true,
        taxableValue: true, cgst: true, sgst: true, igst: true, total: true,
      },
    }),
  ]);
  const summary = summarize(totals);
  const rows: SummaryInvoiceRow[] = invoices.map((i) => {
    const sale = i.direction === "SALE";
    return {
      invoiceDate: i.invoiceDate ? i.invoiceDate.toISOString().slice(0, 10) : "",
      invoiceNumber: i.invoiceNumber ?? "",
      direction: sale ? "SALE" : "PURCHASE",
      partyName: sale ? i.buyerName : i.supplierName,
      partyGstin: sale ? i.buyerGstin : i.supplierGstin,
      placeOfSupply: i.placeOfSupply,
      taxableValue: i.taxableValue ?? 0,
      cgst: i.cgst ?? 0,
      sgst: i.sgst ?? 0,
      igst: i.igst ?? 0,
      total: i.total ?? 0,
    };
  });
  return { month, summary, rows, agrees: rowsAgreeWithLedger(rows, summary) };
}
