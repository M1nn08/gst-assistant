/**
 * Parses the review form (sent as one JSON payload) into InvoiceData.
 * Everything is re-validated on the server; amounts are typed in rupees and
 * converted to paise exactly (no floating point).
 */
import { z } from "zod";
import { normalizeGstin, GST_STATE_CODES } from "@/lib/gstin";
import { parseRupeesInput } from "@/lib/money";
import { parseIsoDate, type InvoiceData } from "@/lib/invoice-data";

const text = (max: number) => z.string().max(max).transform((s) => s.trim());

export const ReviewLinePayload = z.object({
  description: text(500),
  hsnCode: text(20),
  quantity: text(20),
  unit: text(20),
  unitPrice: text(30),
  taxRate: text(10),
  taxableValue: text(30),
  taxAmount: text(30),
});

export const ReviewPayload = z.object({
  direction: z.enum(["PURCHASE", "SALE"]).nullable(),
  documentType: z.enum(["TAX_INVOICE", "BILL_OF_SUPPLY", "CREDIT_NOTE", "DEBIT_NOTE", "OTHER"]),
  supplierName: text(200),
  supplierGstin: text(20),
  buyerName: text(200),
  buyerGstin: text(20),
  invoiceNumber: text(50),
  invoiceDate: text(10),
  placeOfSupply: text(2),
  taxableValue: text(30),
  cgst: text(30),
  sgst: text(30),
  igst: text(30),
  roundOff: text(30),
  total: text(30),
  lines: z.array(ReviewLinePayload).max(300),
  confirmedUncertain: z.boolean(),
});

export type ReviewPayload = z.infer<typeof ReviewPayload>;
export type FieldErrors = Record<string, string>;

export type ParsedReview = {
  data: InvoiceData;
  direction: "PURCHASE" | "SALE" | null;
  confirmedUncertain: boolean;
};

export function parseReviewPayload(raw: unknown): { ok: true; value: ParsedReview } | { ok: false; errors: FieldErrors } {
  const parsed = ReviewPayload.safeParse(raw);
  if (!parsed.success) {
    const errors: FieldErrors = {};
    for (const issue of parsed.error.issues) errors[issue.path.join(".") || "form"] ??= "This value is not valid";
    return { ok: false, errors };
  }
  const p = parsed.data;
  const errors: FieldErrors = {};

  const amount = (field: string, value: string) => {
    try {
      return parseRupeesInput(value);
    } catch {
      errors[field] = "Enter an amount in rupees, e.g. 1180.50";
      return null;
    }
  };
  const number = (field: string, value: string) => {
    if (value === "") return null;
    const n = Number(value.replace(/,/g, ""));
    if (!Number.isFinite(n)) {
      errors[field] = "Enter a number";
      return null;
    }
    return n;
  };
  const orNull = (s: string) => (s === "" ? null : s);

  let invoiceDate: string | null = null;
  if (p.invoiceDate) {
    invoiceDate = parseIsoDate(p.invoiceDate);
    if (!invoiceDate) errors.invoiceDate = "Enter a real date";
  }
  if (p.placeOfSupply && !(p.placeOfSupply in GST_STATE_CODES)) errors.placeOfSupply = "Choose a state";

  const data: InvoiceData = {
    documentType: p.documentType,
    supplierName: orNull(p.supplierName),
    supplierGstin: p.supplierGstin ? normalizeGstin(p.supplierGstin) : null,
    buyerName: orNull(p.buyerName),
    buyerGstin: p.buyerGstin ? normalizeGstin(p.buyerGstin) : null,
    invoiceNumber: orNull(p.invoiceNumber),
    invoiceDate,
    placeOfSupply: orNull(p.placeOfSupply),
    taxableValue: amount("taxableValue", p.taxableValue),
    cgst: amount("cgst", p.cgst),
    sgst: amount("sgst", p.sgst),
    igst: amount("igst", p.igst),
    roundOff: amount("roundOff", p.roundOff),
    total: amount("total", p.total),
    lines: p.lines.map((l, i) => {
      if (!l.description) errors[`lines.${i}.description`] = "Enter a description";
      return {
        description: l.description,
        hsnCode: orNull(l.hsnCode),
        quantity: number(`lines.${i}.quantity`, l.quantity),
        unit: orNull(l.unit),
        unitPrice: amount(`lines.${i}.unitPrice`, l.unitPrice),
        taxRate: number(`lines.${i}.taxRate`, l.taxRate),
        taxableValue: amount(`lines.${i}.taxableValue`, l.taxableValue),
        taxAmount: amount(`lines.${i}.taxAmount`, l.taxAmount),
      };
    }),
  };

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { data, direction: p.direction, confirmedUncertain: p.confirmedUncertain } };
}

/** True when the reviewed values differ from what the AI extracted. */
export function differsFrom(a: InvoiceData, b: InvoiceData): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}
