import "./db";
import "./helpers";
import { afterAll, beforeAll, expect, it } from "vitest";
import { describeDb } from "./db";
import { createBusiness, fakePdf, randomGstin } from "./helpers";
import { extracted } from "./fixtures";
import { parseReviewPayload, type ReviewPayload } from "@/lib/review-input";

describeDb("monthly GST summary (database)", async () => {
  const { prisma } = await import("@/lib/db");
  const { processInvoice } = await import("@/lib/process-invoice");
  const { storeInvoiceUpload } = await import("@/lib/invoice-upload");
  const { saveReview } = await import("@/lib/review");
  const { monthlySummary } = await import("@/lib/summary-queries");
  const { buildGstCsv } = await import("@/lib/summary");

  let actor: { businessId: string; userId: string; business: { gstin: string; stateCode: string } };
  let otherBusinessId: string;
  const supplier = randomGstin("27");
  const kaBuyer = randomGstin("29");

  async function upload(businessId: string) {
    const r = await storeInvoiceUpload(businessId, new File([fakePdf()], "bill.pdf"));
    if (!r.ok) throw new Error(r.error);
    await processInvoice(r.invoiceId, async () => ({ data: extracted({ supplierGstin: supplier }), model: "m" }));
    return r.invoiceId;
  }

  const lines = [
    { description: "Rice 25kg", hsnCode: "1006", quantity: "10", unit: "Bag", unitPrice: "600", taxRate: "18", taxableValue: "6000", taxAmount: "1080" },
    { description: "Oil 15L", hsnCode: "1512", quantity: "2", unit: "Tin", unitPrice: "2000", taxRate: "18", taxableValue: "4000", taxAmount: "720" },
  ];
  const purchase = (invoiceNumber: string, invoiceDate: string): ReviewPayload => ({
    direction: "PURCHASE", documentType: "TAX_INVOICE",
    supplierName: "Sharma & Sons Traders", supplierGstin: supplier,
    buyerName: "Test Shop", buyerGstin: actor.business.gstin,
    invoiceNumber, invoiceDate, placeOfSupply: "27",
    taxableValue: "10000", cgst: "900", sgst: "900", igst: "0", roundOff: "", total: "11800",
    lines, confirmedUncertain: false,
  });
  // An inter-state sale to Karnataka: IGST only.
  const sale = (invoiceNumber: string, invoiceDate: string): ReviewPayload => ({
    direction: "SALE", documentType: "TAX_INVOICE",
    supplierName: "Test Shop", supplierGstin: actor.business.gstin,
    buyerName: "=HYPERLINK(\"x\") Bengaluru Stores", buyerGstin: kaBuyer,
    invoiceNumber, invoiceDate, placeOfSupply: "29",
    taxableValue: "10000", cgst: "0", sgst: "0", igst: "1800", roundOff: "", total: "11800",
    lines, confirmedUncertain: false,
  });
  async function approve(p: ReviewPayload) {
    const parsed = parseReviewPayload(p);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const id = await upload(actor.businessId);
    const r = await saveReview(actor, id, parsed.value, true);
    if (!r.ok || r.status !== "APPROVED") throw new Error(JSON.stringify(r));
  }

  beforeAll(async () => {
    const b = await createBusiness(prisma);
    actor = { businessId: b.id, userId: b.userId, business: { gstin: b.gstin, stateCode: b.stateCode } };
    otherBusinessId = (await createBusiness(prisma)).id;

    await approve(purchase("P-NOV", "2026-11-03"));
    await approve(sale("S-NOV", "2026-11-30"));
    await approve(purchase("P-OCT", "2026-10-31"));
    await upload(actor.businessId); // left in review: must not count
    await upload(otherBusinessId); // another business: must not count
  });
  afterAll(async () => prisma.$disconnect());

  it("counts only approved invoices dated in the month, from the ledger", async () => {
    const nov = (await monthlySummary(actor.businessId, "2026-11"))!;
    expect(nov.summary).toMatchObject({
      salesTaxable: 1_000_000, purchasesTaxable: 1_000_000,
      outputIgst: 180_000, outputCgst: 0, inputCgst: 90_000, inputSgst: 90_000,
      outputTax: 180_000, inputTax: 180_000, netTax: 0,
    });
    expect(nov.rows.map((r) => r.invoiceNumber)).toEqual(["P-NOV", "S-NOV"]);
    expect(nov.rows[1]).toMatchObject({ direction: "SALE", partyGstin: kaBuyer, igst: 180_000 });
    expect(nov.agrees).toBe(true);

    const oct = (await monthlySummary(actor.businessId, "2026-10"))!;
    expect(oct.rows.map((r) => r.invoiceNumber)).toEqual(["P-OCT"]);
    expect(oct.summary.netTax).toBe(-180_000); // input credit, no sales

    const dec = (await monthlySummary(actor.businessId, "2026-12"))!;
    expect(dec.rows).toEqual([]);
    expect(dec.summary.netTax).toBe(0);
  });

  it("shows another business nothing", async () => {
    const other = (await monthlySummary(otherBusinessId, "2026-11"))!;
    expect(other.rows).toEqual([]);
    expect(other.summary.outputTax + other.summary.inputTax).toBe(0);
  });

  it("rejects a malformed month", async () => {
    for (const bad of ["", "2026-13", "2026-1", "2026-11-01", "abc"]) {
      expect(await monthlySummary(actor.businessId, bad)).toBeNull();
    }
  });

  it("exports the month as CSV with formula text neutralised", async () => {
    const nov = (await monthlySummary(actor.businessId, "2026-11"))!;
    const csv = buildGstCsv("2026-11", nov.rows, nov.summary);
    expect(csv).toContain('"2026-11-30","S-NOV","Sale","\'=HYPERLINK(""x"") Bengaluru Stores"');
    expect(csv).toContain('"Output IGST","1800.00"');
    expect(csv).toContain("Not a GST return");
  });
});
