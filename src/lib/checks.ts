/**
 * Code checks on invoice data, run on every AI extraction and again on every
 * human edit before approval. Pure functions: data in, issues out, no
 * database or network, so every rule is unit-tested (checks.test.ts).
 *
 * An "error" blocks approval. A "warning" is shown but doesn't block.
 * Amounts are compared in paise with a tolerance of ±100 paise (₹1) for
 * rounding on printed invoices.
 */
import { isValidGstin, GSTIN_PROBLEM_MESSAGES, gstinProblem, stateName } from "@/lib/gstin";
import { formatPaise, MAX_PAISE } from "@/lib/money";
import type { InvoiceData } from "@/lib/invoice-data";

export type Severity = "error" | "warning";
export type Issue = { code: string; field: string; severity: Severity; message: string };

export type CheckContext = {
  business: { gstin: string; stateCode: string };
  direction: "PURCHASE" | "SALE" | null;
  uncertainFields: string[];
  /** Today's date as YYYY-MM-DD (in India), passed in so checks stay pure. */
  today: string;
};

export const TOLERANCE_PAISE = 100;
const near = (a: number, b: number, tolerance = TOLERANCE_PAISE) => Math.abs(a - b) <= tolerance;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const err = (code: string, field: string, message: string): Issue => ({ code, field, severity: "error", message });
const warn = (code: string, field: string, message: string): Issue => ({ code, field, severity: "warning", message });

/** The 22 September 2025 GST rate rationalisation removed the 12% and 28% slabs for most goods. */
export const GST_2_0_DATE = "2025-09-22";
const RATES_BEFORE = [0, 0.1, 0.25, 1.5, 3, 5, 6, 7.5, 12, 18, 28];
const RATES_FROM = [0, 0.1, 0.25, 1.5, 3, 5, 18, 40];

export function checkDocumentType(d: InvoiceData): Issue[] {
  if (d.documentType === "CREDIT_NOTE" || d.documentType === "DEBIT_NOTE") {
    return [err("unsupported_document", "documentType", "Credit and debit notes aren't supported yet; they can't be posted to the books")];
  }
  if (d.documentType === "OTHER") {
    return [err("unsupported_document", "documentType", "This doesn't look like a tax invoice or bill of supply")];
  }
  return [];
}

export function checkRequired(d: InvoiceData, direction: CheckContext["direction"]): Issue[] {
  const issues: Issue[] = [];
  if (!d.invoiceNumber) issues.push(err("required", "invoiceNumber", "Invoice number is missing"));
  if (!d.invoiceDate) issues.push(err("required", "invoiceDate", "Invoice date is missing or not a real date"));
  if (d.taxableValue == null) issues.push(err("required", "taxableValue", "Taxable value is missing"));
  if (d.total == null) issues.push(err("required", "total", "Grand total is missing"));
  if (!d.supplierName && !d.supplierGstin) issues.push(err("required", "supplierName", "Supplier name or GSTIN is needed"));
  if (direction === "PURCHASE" && !d.supplierGstin && (d.cgst ?? 0) + (d.sgst ?? 0) + (d.igst ?? 0) > 0) {
    issues.push(err("required", "supplierGstin", "A purchase with GST needs the supplier's GSTIN (needed to claim input tax credit)"));
  }
  return issues;
}

export function checkGstins(d: InvoiceData): Issue[] {
  const issues: Issue[] = [];
  for (const field of ["supplierGstin", "buyerGstin"] as const) {
    const value = d[field];
    if (!value) continue;
    const problem = gstinProblem(value);
    if (problem) issues.push(err("gstin_format", field, `${field === "supplierGstin" ? "Supplier" : "Buyer"} GSTIN: ${GSTIN_PROBLEM_MESSAGES[problem]}`));
  }
  return issues;
}

export function checkDirection(d: InvoiceData, ctx: CheckContext): Issue[] {
  const own = ctx.business.gstin;
  if (!ctx.direction) {
    return [err("direction", "direction", "Neither the supplier nor the buyer GSTIN is yours. Choose whether this is a purchase or a sale")];
  }
  if (ctx.direction === "PURCHASE" && d.buyerGstin && d.buyerGstin !== own) {
    return [err("direction", "buyerGstin", "This is marked as a purchase, but the buyer GSTIN is not your business's GSTIN")];
  }
  if (ctx.direction === "SALE" && d.supplierGstin !== own) {
    return [err("direction", "supplierGstin", "This is marked as a sale, but the supplier GSTIN is not your business's GSTIN")];
  }
  return [];
}

export function checkAmountRanges(d: InvoiceData): Issue[] {
  const issues: Issue[] = [];
  for (const field of ["taxableValue", "cgst", "sgst", "igst", "total"] as const) {
    const v = d[field];
    if (v == null) continue;
    if (v < 0) issues.push(err("negative", field, "Amount can't be negative on an invoice"));
    else if (v > MAX_PAISE) issues.push(err("too_large", field, "Amount is above ₹2,14,74,836, the largest this app supports"));
  }
  if (d.roundOff != null && Math.abs(d.roundOff) > TOLERANCE_PAISE) {
    issues.push(warn("round_off", "roundOff", `Round-off of ${formatPaise(d.roundOff)} is more than ₹1`));
  }
  d.lines.forEach((l, i) => {
    for (const field of ["taxableValue", "taxAmount", "unitPrice"] as const) {
      const v = l[field];
      if (v != null && (v < 0 || v > MAX_PAISE)) issues.push(err("line_amount", `lines.${i}.${field}`, `Line ${i + 1}: amount is out of range`));
    }
  });
  return issues;
}

export function checkLineSums(d: InvoiceData): Issue[] {
  if (d.lines.length === 0) return [warn("no_lines", "lines", "No line items were found")];
  const issues: Issue[] = [];
  const lineTaxables = d.lines.map((l) => l.taxableValue);
  if (d.taxableValue != null && lineTaxables.every((v) => v != null)) {
    const lineSum = sum(lineTaxables as number[]);
    if (!near(lineSum, d.taxableValue)) {
      issues.push(err("line_sum", "taxableValue", `Line items add up to ${formatPaise(lineSum)}, but the taxable value says ${formatPaise(d.taxableValue)}`));
    }
  }
  const lineTaxes = d.lines.map((l) => l.taxAmount);
  const invoiceTax = (d.cgst ?? 0) + (d.sgst ?? 0) + (d.igst ?? 0);
  if (lineTaxes.every((v) => v != null)) {
    const lineTaxSum = sum(lineTaxes as number[]);
    if (!near(lineTaxSum, invoiceTax)) {
      issues.push(err("line_tax_sum", "cgst", `Line tax adds up to ${formatPaise(lineTaxSum)}, but CGST + SGST + IGST is ${formatPaise(invoiceTax)}`));
    }
  }
  return issues;
}

export function checkGrandTotal(d: InvoiceData): Issue[] {
  if (d.taxableValue == null || d.total == null) return [];
  const expected = d.taxableValue + (d.cgst ?? 0) + (d.sgst ?? 0) + (d.igst ?? 0) + (d.roundOff ?? 0);
  // With a printed round-off the total should match to the paisa (±1 for display rounding).
  const tolerance = d.roundOff != null ? 1 : TOLERANCE_PAISE;
  if (near(expected, d.total, tolerance)) return [];
  return [err("grand_total", "total", `Taxable value + tax${d.roundOff != null ? " + round-off" : ""} is ${formatPaise(expected)}, but the total says ${formatPaise(d.total)}`)];
}

/** Supplier state and place of supply, as far as they can be known. */
export function taxStates(d: InvoiceData, ctx: CheckContext) {
  const supplierState =
    ctx.direction === "SALE"
      ? ctx.business.stateCode
      : d.supplierGstin && isValidGstin(d.supplierGstin)
        ? d.supplierGstin.slice(0, 2)
        : null;
  let placeOfSupply = d.placeOfSupply;
  let assumed = false;
  if (!placeOfSupply && d.buyerGstin && isValidGstin(d.buyerGstin)) placeOfSupply = d.buyerGstin.slice(0, 2);
  if (!placeOfSupply && ctx.direction) {
    // Simplification: a purchase is delivered to the business; an unregistered
    // buyer on a sale is assumed to be in the business's own state.
    placeOfSupply = ctx.business.stateCode;
    assumed = true;
  }
  return { supplierState, placeOfSupply, assumed };
}

export function checkTaxSplit(d: InvoiceData, ctx: CheckContext): Issue[] {
  const cgst = d.cgst ?? 0;
  const sgst = d.sgst ?? 0;
  const igst = d.igst ?? 0;
  if (cgst + sgst + igst === 0) return []; // exempt, nil-rated or bill of supply
  const { supplierState, placeOfSupply, assumed } = taxStates(d, ctx);
  if (!supplierState || !placeOfSupply) return [];
  const issues: Issue[] = [];
  if (supplierState === placeOfSupply) {
    if (igst !== 0 || !near(cgst, sgst)) {
      issues.push(err("tax_split", "igst", `Supplier and place of supply are both in ${stateName(supplierState)}: expected equal CGST and SGST and no IGST`));
    }
  } else if (cgst !== 0 || sgst !== 0) {
    issues.push(err("tax_split", "cgst", `Supplier is in ${stateName(supplierState)} but place of supply is ${stateName(placeOfSupply)}: expected IGST only`));
  }
  if (assumed && ctx.direction === "SALE" && issues.length === 0 && igst === 0) {
    issues.push(warn("place_of_supply", "placeOfSupply", "No place of supply or buyer GSTIN: assumed a sale within your own state"));
  }
  return issues;
}

export function checkBillOfSupply(d: InvoiceData): Issue[] {
  if (d.documentType !== "BILL_OF_SUPPLY") return [];
  return (d.cgst ?? 0) + (d.sgst ?? 0) + (d.igst ?? 0) > 0
    ? [err("bill_of_supply_tax", "cgst", "A bill of supply should not charge GST")]
    : [];
}

export function checkLineTax(d: InvoiceData): Issue[] {
  const issues: Issue[] = [];
  d.lines.forEach((l, i) => {
    if (l.taxableValue == null || l.taxAmount == null || l.taxRate == null) return;
    const expected = Math.round((l.taxableValue * l.taxRate) / 100);
    const tolerance = Math.max(TOLERANCE_PAISE, Math.round(l.taxableValue * 0.005));
    if (!near(expected, l.taxAmount, tolerance)) {
      issues.push(warn("line_tax", `lines.${i}.taxAmount`, `Line ${i + 1}: ${l.taxRate}% of ${formatPaise(l.taxableValue)} is ${formatPaise(expected)}, but the tax says ${formatPaise(l.taxAmount)}`));
    }
  });
  return issues;
}

export function checkRates(d: InvoiceData): Issue[] {
  const issues: Issue[] = [];
  const afterReform = d.invoiceDate != null && d.invoiceDate >= GST_2_0_DATE;
  const allowed = afterReform ? RATES_FROM : RATES_BEFORE;
  d.lines.forEach((l, i) => {
    if (l.taxRate == null || allowed.includes(l.taxRate)) return;
    const message =
      afterReform && (l.taxRate === 12 || l.taxRate === 28)
        ? `Line ${i + 1}: ${l.taxRate}% was mostly removed on 22 Sep 2025; check the rate`
        : `Line ${i + 1}: ${l.taxRate}% is not a usual GST rate`;
    issues.push(warn("tax_rate", `lines.${i}.taxRate`, message));
  });
  return issues;
}

export function checkDate(d: InvoiceData, today: string): Issue[] {
  if (!d.invoiceDate) return [];
  if (d.invoiceDate > today) return [err("future_date", "invoiceDate", "The invoice date is in the future")];
  const t = new Date(`${today}T00:00:00Z`);
  t.setUTCMonth(t.getUTCMonth() - 18);
  if (d.invoiceDate < t.toISOString().slice(0, 10)) {
    return [warn("old_date", "invoiceDate", "The invoice is more than 18 months old")];
  }
  return [];
}

export function checkUncertain(uncertainFields: string[]): Issue[] {
  if (uncertainFields.length === 0) return [];
  return [err("uncertain", "uncertainFields", `The AI found these hard to read: ${uncertainFields.join(", ")}. Check them against the document`)];
}

export function runAllChecks(d: InvoiceData, ctx: CheckContext): Issue[] {
  return [
    ...checkDocumentType(d),
    ...checkRequired(d, ctx.direction),
    ...checkGstins(d),
    ...checkDirection(d, ctx),
    ...checkAmountRanges(d),
    ...checkLineSums(d),
    ...checkGrandTotal(d),
    ...checkTaxSplit(d, ctx),
    ...checkBillOfSupply(d),
    ...checkLineTax(d),
    ...checkRates(d),
    ...checkDate(d, ctx.today),
    ...checkUncertain(ctx.uncertainFields),
  ];
}

export const hasErrors = (issues: Issue[]) => issues.some((i) => i.severity === "error");

/** Today's calendar date in India (UTC+5:30), as YYYY-MM-DD. */
export function todayInIndia(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
