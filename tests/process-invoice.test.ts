import "./db";
import "./helpers";
import { afterAll, beforeAll, expect, it } from "vitest";
import { describeDb } from "./db";
import { createBusiness, fakePdf } from "./helpers";
import { extracted, KA_SUPPLIER } from "./fixtures";
import type { ExtractInvoice } from "@/lib/ai";
import { ExtractionError } from "@/lib/ai";

describeDb("processInvoice (database)", async () => {
  const { prisma } = await import("@/lib/db");
  const { processInvoice } = await import("@/lib/process-invoice");
  const { storeInvoiceUpload } = await import("@/lib/invoice-upload");

  let businessId: string;
  let gstin: string;

  beforeAll(async () => {
    const business = await createBusiness(prisma);
    businessId = business.id;
    gstin = business.gstin;
  });
  afterAll(async () => prisma.$disconnect());

  async function upload() {
    const file = new File([fakePdf()], "bill.pdf", { type: "application/pdf" });
    const result = await storeInvoiceUpload(businessId, file);
    if (!result.ok) throw new Error(result.error);
    return result.invoiceId;
  }

  it("stores a clean extraction for review, never approving it", async () => {
    const id = await upload();
    const extract: ExtractInvoice = async () => ({
      data: extracted({ supplierGstin: KA_SUPPLIER, buyerGstin: gstin, placeOfSupply: null, cgst: 0, sgst: 0, igst: 1800 }),
      model: "test-model",
    });
    await processInvoice(id, extract);
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { position: "asc" } } } });
    expect(inv.status).toBe("NEEDS_REVIEW");
    expect(inv.direction).toBe("PURCHASE");
    expect(inv.total).toBe(1_180_000);
    expect(inv.igst).toBe(180_000);
    expect(inv.issues).toEqual([]);
    expect(inv.lines.map((l) => l.taxableValue)).toEqual([600_000, 400_000]);
    expect(inv.invoiceDate?.toISOString().slice(0, 10)).toBe("2026-11-15");
    expect((inv.aiRaw as { total: number }).total).toBe(11800); // original kept as returned
  });

  it("records check failures as issues", async () => {
    const id = await upload();
    await processInvoice(id, async () => ({
      data: extracted({ buyerGstin: gstin, invoiceNumber: "INV-202", total: 12000, uncertainFields: ["total"] }),
      model: "test-model",
    }));
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    const codes = (inv.issues as { code: string }[]).map((i) => i.code);
    expect(inv.status).toBe("NEEDS_REVIEW");
    expect(codes).toEqual(expect.arrayContaining(["grand_total", "uncertain"]));
  });

  it("flags a second upload of the same supplier invoice as a duplicate", async () => {
    const first = await upload();
    const second = await upload();
    const extract: ExtractInvoice = async () => ({ data: extracted({ buyerGstin: gstin, invoiceNumber: "DUP-1" }), model: "m" });
    await processInvoice(first, extract);
    await processInvoice(second, extract);
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: second } });
    expect((inv.issues as { code: string }[])[0].code).toBe("duplicate");
  });

  it("marks non-invoices and AI failures as FAILED with a readable reason", async () => {
    const notInvoice = await upload();
    await processInvoice(notInvoice, async () => ({ data: extracted({ isInvoice: false }), model: "m" }));
    expect(await prisma.invoice.findUniqueOrThrow({ where: { id: notInvoice } })).toMatchObject({
      status: "FAILED",
      errorMessage: "This doesn't look like an invoice or bill.",
    });

    const busy = await upload();
    await processInvoice(busy, async () => {
      throw new ExtractionError("The AI service is busy right now. Retry in a minute.", true);
    });
    expect(await prisma.invoice.findUniqueOrThrow({ where: { id: busy } })).toMatchObject({
      status: "FAILED",
      errorMessage: "The AI service is busy right now. Retry in a minute.",
    });

    // A failed invoice can be retried.
    await processInvoice(busy, async () => ({ data: extracted({ buyerGstin: gstin, invoiceNumber: "RETRY-1" }), model: "m" }));
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: busy } })).status).toBe("NEEDS_REVIEW");
  });

  it("hides unexpected errors behind a generic message", async () => {
    const id = await upload();
    await processInvoice(id, async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.1 secret-internal-host");
    });
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    expect(inv.status).toBe("FAILED");
    expect(inv.errorMessage).not.toContain("secret");
  });

  it("does nothing when the invoice is already being processed or reviewed", async () => {
    const id = await upload();
    let calls = 0;
    const extract: ExtractInvoice = async () => {
      calls++;
      return { data: extracted({ buyerGstin: gstin, invoiceNumber: "ONCE-1" }), model: "m" };
    };
    await Promise.all([processInvoice(id, extract), processInvoice(id, extract)]);
    await processInvoice(id, extract);
    expect(calls).toBe(1);
  });
});
