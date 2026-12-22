import { isValidGstin, normalizeGstin, GST_STATE_CODES } from "@/lib/gstin";
import { rupeesToPaise } from "@/lib/money";
import type { ExtractedInvoice } from "@/lib/extraction-schema";

export type DocumentTypeValue = "TAX_INVOICE" | "BILL_OF_SUPPLY" | "CREDIT_NOTE" | "DEBIT_NOTE" | "OTHER";

/** One line item, amounts in paise. */
export type InvoiceLineData = {
  description: string;
  hsnCode: string | null;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  taxRate: number | null;
  taxableValue: number | null;
  taxAmount: number | null;
};

/** Invoice fields as the checks and the database see them: amounts in paise, dates as YYYY-MM-DD. */
export type InvoiceData = {
  documentType: DocumentTypeValue | null;
  supplierName: string | null;
  supplierGstin: string | null;
  buyerName: string | null;
  buyerGstin: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  placeOfSupply: string | null; // 2-digit state code
  taxableValue: number | null;
  cgst: number | null;
  sgst: number | null;
  igst: number | null;
  roundOff: number | null;
  total: number | null;
  lines: InvoiceLineData[];
};

const blankToNull = (s: string | null | undefined) => {
  const t = s?.trim();
  return t ? t : null;
};

const paise = (n: number | null) => (n == null ? null : rupeesToPaise(n));

/** A GSTIN as printed, normalized; kept even if malformed so the checks can flag it. */
function cleanGstin(raw: string | null): string | null {
  const t = blankToNull(raw);
  return t ? normalizeGstin(t) : null;
}

const STATE_NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(GST_STATE_CODES).map(([code, name]) => [name.toLowerCase().replace(/[^a-z]/g, ""), code]),
);

/** "27-Maharashtra", "Maharashtra (27)", "27" or "Maharashtra" → "27"; anything else → null. */
export function parsePlaceOfSupply(raw: string | null): string | null {
  const t = blankToNull(raw);
  if (!t) return null;
  const digits = t.match(/\b(\d{2})\b/);
  if (digits && digits[1] in GST_STATE_CODES) return digits[1];
  const key = t.toLowerCase().replace(/[^a-z]/g, "");
  return STATE_NAME_TO_CODE[key] ?? null;
}

/** Accepts only a real calendar date in YYYY-MM-DD form. */
export function parseIsoDate(raw: string | null): string | null {
  const t = blankToNull(raw);
  if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const d = new Date(`${t}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t ? t : null;
}

/** Converts the AI's output (rupees, free text) to InvoiceData (paise, codes). Nothing is invented. */
export function fromExtraction(x: ExtractedInvoice): InvoiceData {
  return {
    documentType: x.documentType,
    supplierName: blankToNull(x.supplierName),
    supplierGstin: cleanGstin(x.supplierGstin),
    buyerName: blankToNull(x.buyerName),
    buyerGstin: cleanGstin(x.buyerGstin),
    invoiceNumber: blankToNull(x.invoiceNumber),
    invoiceDate: parseIsoDate(x.invoiceDate),
    placeOfSupply: parsePlaceOfSupply(x.placeOfSupply),
    taxableValue: paise(x.taxableValue),
    cgst: paise(x.cgst),
    sgst: paise(x.sgst),
    igst: paise(x.igst),
    roundOff: paise(x.roundOff),
    total: paise(x.total),
    lines: x.lines.map((l) => ({
      description: l.description.trim() || "(no description)",
      hsnCode: blankToNull(l.hsnCode),
      quantity: l.quantity,
      unit: blankToNull(l.unit),
      unitPrice: paise(l.unitPrice),
      taxRate: l.taxRate,
      taxableValue: paise(l.taxableValue),
      taxAmount: paise(l.taxAmount),
    })),
  };
}

/** Purchase or sale, from which side carries the business's own GSTIN. */
export function inferDirection(data: Pick<InvoiceData, "supplierGstin" | "buyerGstin">, businessGstin: string) {
  const own = normalizeGstin(businessGstin);
  const isSupplier = data.supplierGstin === own;
  const isBuyer = data.buyerGstin === own;
  if (isSupplier && !isBuyer) return "SALE" as const;
  if (isBuyer && !isSupplier) return "PURCHASE" as const;
  return null;
}

/** Key that identifies one supplier invoice, used to stop it being approved twice. */
export function approvedKeyFor(businessId: string, supplierGstin: string | null, supplierName: string | null, invoiceNumber: string) {
  const supplier = supplierGstin && isValidGstin(supplierGstin) ? supplierGstin : `name:${(supplierName ?? "").trim().toLowerCase()}`;
  return `${businessId}:${supplier}:${invoiceNumber.trim().toUpperCase().replace(/\s+/g, "")}`;
}
