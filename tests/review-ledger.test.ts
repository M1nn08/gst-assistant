import "./db";
import "./helpers";
import { afterAll, beforeAll, expect, it } from "vitest";
import { describeDb } from "./db";
import { createBusiness, fakePdf, randomGstin } from "./helpers";
import { extracted } from "./fixtures";
import type { ReviewPayload } from "@/lib/review-input";
import { parseReviewPayload } from "@/lib/review-input";

describeDb("review, approval and ledger (database)", async () => {
  const { prisma } = await import("@/lib/db");
  const { processInvoice } = await import("@/lib/process-invoice");
  const { storeInvoiceUpload } = await import("@/lib/invoice-upload");
  const { saveReview, discardInvoice } = await import("@/lib/review");

  let actor: { businessId: string; userId: string; business: { gstin: string; stateCode: string } };
  const supplier = randomGstin("27");

  beforeAll(async () => {
    const b = await createBusiness(prisma);
    actor = { businessId: b.id, userId: b.userId, business: { gstin: b.gstin, stateCode: b.stateCode } };
  });
  afterAll(async () => prisma.$disconnect());

  async function readyInvoice(invoiceNumber: string, overrides = {}) {
    const result = await storeInvoiceUpload(actor.businessId, new File([fakePdf()], "bill.pdf"));
    if (!result.ok) throw new Error(result.error);
    await processInvoice(result.invoiceId, async () => ({
      data: extracted({ supplierGstin: supplier, buyerGstin: actor.business.gstin, invoiceNumber, ...overrides }),
      model: "m",
    }));
    return result.invoiceId;
  }

  const payload = (over: Partial<ReviewPayload> = {}): ReviewPayload => ({
    direction: "PURCHASE",
    documentType: "TAX_INVOICE",
    supplierName: "Sharma & Sons Traders",
    supplierGstin: supplier,
    buyerName: "Test Shop",
    buyerGstin: actor.business.gstin,
    invoiceNumber: "R-1",
    invoiceDate: "2026-11-15",
    placeOfSupply: "27",
    taxableValue: "10000",
    cgst: "900",
    sgst: "900",
    igst: "0",
    roundOff: "",
    total: "11800",
    lines: [
      { description: "Rice 25kg", hsnCode: "1006", quantity: "10", unit: "Bag", unitPrice: "600", taxRate: "18", taxableValue: "6000", taxAmount: "1080" },
      { description: "Oil 15L", hsnCode: "1512", quantity: "2", unit: "Tin", unitPrice: "2000", taxRate: "18", taxableValue: "4000", taxAmount: "720" },
    ],
    confirmedUncertain: false,
    ...over,
  });
  const parse = (p: ReviewPayload) => {
    const r = parseReviewPayload(p);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    return r.value;
  };

  it("approves a reviewed invoice and posts one balanced journal entry", async () => {
    const id = await readyInvoice("R-1");
    const result = await saveReview(actor, id, parse(payload()), true);
    expect(result).toMatchObject({ ok: true, status: "APPROVED" });

    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id }, include: { journalEntry: { include: { lines: true } } } });
    expect(inv.status).toBe("APPROVED");
    expect(inv.wasEdited).toBe(false);
    const lines = inv.journalEntry!.lines;
    expect(lines.reduce((a, l) => a + l.debit, 0)).toBe(1_180_000);
    expect(lines.reduce((a, l) => a + l.credit, 0)).toBe(1_180_000);
    expect(await prisma.auditLog.count({ where: { entityId: id, action: "invoice.approved" } })).toBe(1);

    // A second approval (another tab, double click) changes nothing.
    expect(await saveReview(actor, id, parse(payload()), true)).toMatchObject({ ok: false });
    expect(await prisma.journalEntry.count({ where: { invoiceId: id } })).toBe(1);
  });

  it("refuses approval while checks fail, but saves the corrections", async () => {
    const id = await readyInvoice("R-2");
    const result = await saveReview(actor, id, parse(payload({ invoiceNumber: "R-2", total: "12000" })), true);
    expect(result.ok).toBe(false);
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    expect(inv.status).toBe("NEEDS_REVIEW");
    expect(inv.total).toBe(1_200_000);
    expect(inv.wasEdited).toBe(true);
    expect(await prisma.journalEntry.count({ where: { invoiceId: id } })).toBe(0);
  });

  it("requires the owner to confirm fields the AI was unsure about", async () => {
    const id = await readyInvoice("R-3", { uncertainFields: ["total"] });
    expect((await saveReview(actor, id, parse(payload({ invoiceNumber: "R-3" })), true)).ok).toBe(false);
    expect(await saveReview(actor, id, parse(payload({ invoiceNumber: "R-3", confirmedUncertain: true })), true)).toMatchObject({ ok: true, status: "APPROVED" });
  });

  it("never approves the same supplier invoice twice", async () => {
    const id = await readyInvoice("R-1"); // same supplier and number as the first test
    const result = await saveReview(actor, id, parse(payload()), true);
    expect(result.ok).toBe(false);
    expect(await prisma.invoice.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "NEEDS_REVIEW" });
  });

  it("keeps other businesses out", async () => {
    const id = await readyInvoice("R-4");
    const other = await createBusiness(prisma);
    const intruder = { businessId: other.id, userId: other.userId, business: { gstin: other.gstin, stateCode: other.stateCode } };
    expect(await saveReview(intruder, id, parse(payload({ invoiceNumber: "R-4" })), true)).toEqual({ ok: false, error: "Invoice not found" });
    expect(await discardInvoice(intruder, id)).toEqual({ ok: false, error: "Invoice not found" });
  });

  it("discards unapproved invoices but never approved ones", async () => {
    const id = await readyInvoice("R-5");
    expect(await discardInvoice(actor, id)).toEqual({ ok: true });
    expect(await prisma.invoice.findUnique({ where: { id } })).toBeNull();

    const approved = await prisma.invoice.findFirstOrThrow({ where: { businessId: actor.businessId, status: "APPROVED" } });
    expect((await discardInvoice(actor, approved.id)).ok).toBe(false);
  });

  it("enforces ledger rules in the database itself", async () => {
    const approved = await prisma.invoice.findFirstOrThrow({
      where: { businessId: actor.businessId, status: "APPROVED" },
      include: { journalEntry: { include: { lines: true } } },
    });
    const entry = approved.journalEntry!;

    // Posted lines and entries can't be changed or deleted.
    await expect(prisma.ledgerLine.update({ where: { id: entry.lines[0].id }, data: { debit: 1 } })).rejects.toThrow(/can't be changed/);
    await expect(prisma.journalEntry.delete({ where: { id: entry.id } })).rejects.toThrow();
    // Approved invoices are locked.
    await expect(prisma.invoice.update({ where: { id: approved.id }, data: { total: 1 } })).rejects.toThrow(/locked/);

    // An unbalanced entry is refused at commit.
    const pending = await readyInvoice("R-6");
    await expect(
      prisma.journalEntry.create({
        data: {
          businessId: actor.businessId, invoiceId: pending, date: new Date("2026-11-15"), memo: "bad", postedById: actor.userId,
          lines: { create: [{ account: "PURCHASES", debit: 100 }, { account: "ACCOUNTS_PAYABLE", credit: 99 }] },
        },
      }),
    ).rejects.toThrow(/not balanced/);
    // A line with both sides is refused.
    await expect(
      prisma.journalEntry.create({
        data: {
          businessId: actor.businessId, invoiceId: pending, date: new Date("2026-11-15"), memo: "bad", postedById: actor.userId,
          lines: { create: [{ account: "PURCHASES", debit: 100, credit: 100 }, { account: "ACCOUNTS_PAYABLE", credit: 0, debit: 0 }] },
        },
      }),
    ).rejects.toThrow();
    expect(await prisma.journalEntry.count({ where: { invoiceId: pending } })).toBe(0);
  });
});
