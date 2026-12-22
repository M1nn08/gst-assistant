/**
 * Monthly GST summary, computed only from the ledger (approved, reviewed
 * invoices). An internal bookkeeping estimate, not a GST return: real
 * set-off rules (IGST credit first, cross-utilisation order, blocked
 * credits, reverse charge, carry-forward) are not applied.
 */
import type { AccountTotals } from "@/lib/ledger-queries";
import { paiseToRupeeString } from "@/lib/money";

export type GstSummary = {
  salesTaxable: number;
  purchasesTaxable: number;
  outputCgst: number;
  outputSgst: number;
  outputIgst: number;
  inputCgst: number;
  inputSgst: number;
  inputIgst: number;
  outputTax: number;
  inputTax: number;
  /** Output tax − input tax. Positive: estimated payable. Negative: credit to carry forward. */
  netTax: number;
};

export function summarize(totals: AccountTotals[]): GstSummary {
  const t = (account: AccountTotals["account"]) => totals.find((x) => x.account === account) ?? { debit: 0, credit: 0 };
  const creditBalance = (a: AccountTotals["account"]) => t(a).credit - t(a).debit;
  const debitBalance = (a: AccountTotals["account"]) => t(a).debit - t(a).credit;
  const s = {
    salesTaxable: creditBalance("SALES"),
    purchasesTaxable: debitBalance("PURCHASES"),
    outputCgst: creditBalance("OUTPUT_CGST"),
    outputSgst: creditBalance("OUTPUT_SGST"),
    outputIgst: creditBalance("OUTPUT_IGST"),
    inputCgst: debitBalance("INPUT_CGST"),
    inputSgst: debitBalance("INPUT_SGST"),
    inputIgst: debitBalance("INPUT_IGST"),
  };
  const outputTax = s.outputCgst + s.outputSgst + s.outputIgst;
  const inputTax = s.inputCgst + s.inputSgst + s.inputIgst;
  return { ...s, outputTax, inputTax, netTax: outputTax - inputTax };
}

export type SummaryInvoiceRow = {
  invoiceDate: string; // YYYY-MM-DD
  invoiceNumber: string;
  direction: "PURCHASE" | "SALE";
  partyName: string | null;
  partyGstin: string | null;
  placeOfSupply: string | null;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
};

/** Totals of the invoice-wise rows, to cross-check against the ledger (they must agree). */
export function totalsFromRows(rows: SummaryInvoiceRow[]) {
  const sumOf = (dir: "PURCHASE" | "SALE", key: "taxableValue" | "cgst" | "sgst" | "igst") =>
    rows.filter((r) => r.direction === dir).reduce((a, r) => a + r[key], 0);
  return {
    salesTaxable: sumOf("SALE", "taxableValue"),
    purchasesTaxable: sumOf("PURCHASE", "taxableValue"),
    outputTax: sumOf("SALE", "cgst") + sumOf("SALE", "sgst") + sumOf("SALE", "igst"),
    inputTax: sumOf("PURCHASE", "cgst") + sumOf("PURCHASE", "sgst") + sumOf("PURCHASE", "igst"),
  };
}

export function rowsAgreeWithLedger(rows: SummaryInvoiceRow[], s: GstSummary): boolean {
  const r = totalsFromRows(rows);
  return r.salesTaxable === s.salesTaxable && r.purchasesTaxable === s.purchasesTaxable && r.outputTax === s.outputTax && r.inputTax === s.inputTax;
}

/**
 * One CSV field. Always quoted, inner quotes doubled (RFC 4180). Text that a
 * spreadsheet would run as a formula (starting with = + - @ tab or CR) gets a
 * leading apostrophe, so a supplier name can't inject a formula.
 */
export function csvField(value: string | number | null | undefined, { text = true } = {}): string {
  let s = value == null ? "" : String(value);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const HEADER = ["Invoice date", "Invoice number", "Type", "Party", "Party GSTIN", "Place of supply", "Taxable value", "CGST", "SGST", "IGST", "Invoice total"];

/** CSV for one month: a UTF-8 BOM (so Excel shows ₹ and Indian-language names), invoice rows, then totals. */
export function buildGstCsv(month: string, rows: SummaryInvoiceRow[], s: GstSummary): string {
  const amount = (p: number) => csvField(paiseToRupeeString(p), { text: false });
  const lines = [HEADER.map((h) => csvField(h)).join(",")];
  for (const r of rows) {
    lines.push(
      [
        csvField(r.invoiceDate),
        csvField(r.invoiceNumber),
        csvField(r.direction === "SALE" ? "Sale" : "Purchase"),
        csvField(r.partyName),
        csvField(r.partyGstin),
        csvField(r.placeOfSupply),
        amount(r.taxableValue),
        amount(r.cgst),
        amount(r.sgst),
        amount(r.igst),
        amount(r.total),
      ].join(","),
    );
  }
  lines.push("");
  const summaryRows: [string, number][] = [
    ["Sales (taxable value)", s.salesTaxable],
    ["Purchases (taxable value)", s.purchasesTaxable],
    ["Output CGST", s.outputCgst],
    ["Output SGST", s.outputSgst],
    ["Output IGST", s.outputIgst],
    ["Input CGST", s.inputCgst],
    ["Input SGST", s.inputSgst],
    ["Input IGST", s.inputIgst],
    ["Net GST (output − input, estimate)", s.netTax],
  ];
  lines.push(csvField(`Summary for ${month}`));
  for (const [label, value] of summaryRows) lines.push(`${csvField(label)},${amount(value)}`);
  lines.push(csvField("Bookkeeping estimate from approved invoices. Not a GST return; confirm with your accountant before filing."));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
