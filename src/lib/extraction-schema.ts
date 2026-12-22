import { z } from "zod";

/**
 * What the AI must return for one document. Every field the model cannot
 * read is null; it must never guess or calculate. Amounts are rupees exactly
 * as printed; code converts them to paise and checks them (src/lib/checks.ts).
 */
const amount = (what: string) =>
  z.number().nullable().describe(`${what}, in rupees as printed (plain number, no commas or ₹). null if not printed or unreadable.`);

export const ExtractedLine = z.object({
  description: z.string().describe("Item or service description as printed"),
  hsnCode: z.string().nullable().describe("HSN or SAC code as printed, or null"),
  quantity: z.number().nullable().describe("Quantity as printed, or null"),
  unit: z.string().nullable().describe("Unit as printed (e.g. Nos, Kg, Pcs), or null"),
  unitPrice: amount("Price per unit before tax"),
  taxRate: z.number().nullable().describe("Total GST rate in percent for this line (CGST+SGST, or IGST), e.g. 18. null if not printed"),
  taxableValue: amount("Line taxable value before tax"),
  taxAmount: amount("Total GST amount for this line"),
});

export const ExtractedInvoice = z.object({
  isInvoice: z.boolean().describe("true only if this is a GST invoice, bill, credit note or debit note"),
  documentType: z
    .enum(["TAX_INVOICE", "BILL_OF_SUPPLY", "CREDIT_NOTE", "DEBIT_NOTE", "OTHER"])
    .describe("Type printed on the document; TAX_INVOICE for an ordinary GST invoice or bill"),
  supplierName: z.string().nullable().describe("Seller / supplier name"),
  supplierGstin: z.string().nullable().describe("Seller's 15-character GSTIN exactly as printed"),
  buyerName: z.string().nullable().describe("Buyer / recipient name ('Bill to')"),
  buyerGstin: z.string().nullable().describe("Buyer's 15-character GSTIN exactly as printed"),
  invoiceNumber: z.string().nullable().describe("Invoice or bill number exactly as printed"),
  invoiceDate: z.string().nullable().describe("Invoice date converted to YYYY-MM-DD. Indian invoices print dates day first (DD/MM/YYYY)"),
  placeOfSupply: z.string().nullable().describe("Place of supply as printed (state name and/or 2-digit state code), or null"),
  lines: z.array(ExtractedLine).describe("Every line item, in printed order"),
  taxableValue: amount("Total taxable value (before tax)"),
  cgst: amount("Total CGST"),
  sgst: amount("Total SGST / UTGST"),
  igst: amount("Total IGST"),
  roundOff: amount("Round-off adjustment (negative if subtracted)"),
  total: amount("Grand total / invoice value payable"),
  uncertainFields: z
    .array(z.string())
    .describe("Names of fields above (e.g. 'total', 'invoiceDate', 'lines[2].taxAmount') that were hard to read or ambiguous"),
});

export type ExtractedInvoice = z.infer<typeof ExtractedInvoice>;
export type ExtractedLine = z.infer<typeof ExtractedLine>;
