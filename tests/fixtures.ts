import type { ExtractedInvoice } from "@/lib/extraction-schema";
import type { InvoiceData } from "@/lib/invoice-data";

// Invented test data only. 27AAPFU0939F1ZV and 29AAGCB7383J1Z4 are well-formed
// sample GSTINs (Maharashtra and Karnataka).
export const OWN_GSTIN = "27AAPFU0939F1ZV"; // the business (Maharashtra)
export const MH_SUPPLIER = "27AABCU9603R1ZN"; // another Maharashtra business
export const KA_SUPPLIER = "29AAGCB7383J1Z4";

export const business = { gstin: OWN_GSTIN, stateCode: "27" };

/** An intra-state purchase of ₹10,000 at 18%: CGST ₹900 + SGST ₹900 = ₹11,800. */
export function purchase(overrides: Partial<InvoiceData> = {}): InvoiceData {
  return {
    documentType: "TAX_INVOICE",
    supplierName: "Sharma & Sons Traders",
    supplierGstin: MH_SUPPLIER,
    buyerName: "Test Shop",
    buyerGstin: OWN_GSTIN,
    invoiceNumber: "INV-101",
    invoiceDate: "2026-11-15",
    placeOfSupply: null,
    taxableValue: 1_000_000,
    cgst: 90_000,
    sgst: 90_000,
    igst: 0,
    roundOff: null,
    total: 1_180_000,
    lines: [
      { description: "Rice 25kg", hsnCode: "1006", quantity: 10, unit: "Bag", unitPrice: 60_000, taxRate: 18, taxableValue: 600_000, taxAmount: 108_000 },
      { description: "Oil 15L", hsnCode: "1512", quantity: 2, unit: "Tin", unitPrice: 200_000, taxRate: 18, taxableValue: 400_000, taxAmount: 72_000 },
    ],
    ...overrides,
  };
}

export function extracted(overrides: Partial<ExtractedInvoice> = {}): ExtractedInvoice {
  return {
    isInvoice: true,
    documentType: "TAX_INVOICE",
    supplierName: "Sharma & Sons Traders",
    supplierGstin: MH_SUPPLIER,
    buyerName: "Test Shop",
    buyerGstin: OWN_GSTIN,
    invoiceNumber: "INV-101",
    invoiceDate: "2026-11-15",
    placeOfSupply: "27-Maharashtra",
    lines: [
      { description: "Rice 25kg", hsnCode: "1006", quantity: 10, unit: "Bag", unitPrice: 600, taxRate: 18, taxableValue: 6000, taxAmount: 1080 },
      { description: "Oil 15L", hsnCode: "1512", quantity: 2, unit: "Tin", unitPrice: 2000, taxRate: 18, taxableValue: 4000, taxAmount: 720 },
    ],
    taxableValue: 10000,
    cgst: 900,
    sgst: 900,
    igst: 0,
    roundOff: null,
    total: 11800,
    uncertainFields: [],
    ...overrides,
  };
}
