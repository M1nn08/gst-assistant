import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { deleteFile } from "@/lib/storage";
import { hasErrors, runAllChecks, todayInIndia, type Issue } from "@/lib/checks";
import { approvedKeyFor, fromExtraction, type InvoiceData } from "@/lib/invoice-data";
import { ExtractedInvoice } from "@/lib/extraction-schema";
import { buildJournalLines } from "@/lib/ledger";
import { differsFrom, type ParsedReview } from "@/lib/review-input";
import { fieldsForDb, linesForDb } from "@/lib/process-invoice";

export type ReviewResult =
  | { ok: true; status: "NEEDS_REVIEW" | "APPROVED"; issues: Issue[] }
  | { ok: false; error: string; issues?: Issue[] };

type Actor = { businessId: string; userId: string; business: { gstin: string; stateCode: string } };

/** The AI's original values as InvoiceData, for the wasEdited flag. */
function originalData(aiRaw: unknown): InvoiceData | null {
  const parsed = ExtractedInvoice.safeParse(aiRaw);
  return parsed.success ? fromExtraction(parsed.data) : null;
}

/** Locks the invoice row for this transaction and checks it belongs to the business. */
async function lockInvoice(tx: Prisma.TransactionClient, invoiceId: string, businessId: string) {
  const rows = await tx.$queryRaw<{ status: string; uncertainFields: string[]; aiRaw: unknown }[]>`
    SELECT status, "uncertainFields", "aiRaw" FROM "Invoice"
    WHERE id = ${invoiceId} AND "businessId" = ${businessId}
    FOR UPDATE`;
  return rows[0] ?? null;
}

/**
 * Saves the owner's corrections and, if asked, approves the invoice and posts
 * its journal entry, all in one database transaction: either everything is
 * saved or nothing is. The checks run again on the corrected values; any
 * error blocks approval.
 */
export async function saveReview(actor: Actor, invoiceId: string, review: ParsedReview, approve: boolean): Promise<ReviewResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const current = await lockInvoice(tx, invoiceId, actor.businessId);
      if (!current) return { ok: false, error: "Invoice not found" } as const;
      if (current.status !== "NEEDS_REVIEW") {
        return { ok: false, error: current.status === "APPROVED" ? "This invoice is already approved." : "This invoice isn't ready for review." } as const;
      }

      // Fields the AI couldn't read stay flagged until the owner confirms them.
      const uncertainFields = review.confirmedUncertain ? [] : current.uncertainFields;
      const issues = runAllChecks(review.data, {
        business: actor.business,
        direction: review.direction,
        uncertainFields,
        today: todayInIndia(),
      });
      const original = originalData(current.aiRaw);
      const wasEdited = original ? differsFrom(original, review.data) : true;
      const fields = { ...fieldsForDb(review.data), direction: review.direction, uncertainFields, wasEdited };

      await tx.invoiceLine.deleteMany({ where: { invoiceId } });
      await tx.invoiceLine.createMany({ data: linesForDb(review.data).map((l) => ({ ...l, invoiceId })) });

      if (!approve || hasErrors(issues)) {
        await tx.invoice.update({
          where: { id: invoiceId },
          data: { ...fields, issues: issues as unknown as Prisma.InputJsonValue },
        });
        await tx.auditLog.create({
          data: { businessId: actor.businessId, userId: actor.userId, action: "invoice.corrected", entityType: "Invoice", entityId: invoiceId, details: { wasEdited } },
        });
        if (approve) return { ok: false, error: "Fix the highlighted problems before approving.", issues } as const;
        return { ok: true, status: "NEEDS_REVIEW", issues } as const;
      }

      // Approval. The checks guarantee these values are present and consistent.
      const d = review.data;
      const direction = review.direction!;
      const journalLines = buildJournalLines({
        direction,
        taxableValue: d.taxableValue!,
        cgst: d.cgst ?? 0,
        sgst: d.sgst ?? 0,
        igst: d.igst ?? 0,
        total: d.total!,
      });
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          ...fields,
          issues: issues as unknown as Prisma.InputJsonValue,
          status: "APPROVED",
          approvedAt: new Date(),
          approvedById: actor.userId,
          approvedKey: approvedKeyFor(actor.businessId, d.supplierGstin, d.supplierName, d.invoiceNumber!),
        },
      });
      const party = direction === "PURCHASE" ? d.supplierName ?? d.supplierGstin : d.buyerName ?? d.buyerGstin ?? "customer";
      const entry = await tx.journalEntry.create({
        data: {
          businessId: actor.businessId,
          invoiceId,
          date: new Date(`${d.invoiceDate}T00:00:00Z`),
          memo: `${direction === "PURCHASE" ? "Purchase from" : "Sale to"} ${party}, invoice ${d.invoiceNumber}`.slice(0, 300),
          postedById: actor.userId,
          lines: { create: journalLines },
        },
      });
      await tx.auditLog.createMany({
        data: [
          { businessId: actor.businessId, userId: actor.userId, action: "invoice.approved", entityType: "Invoice", entityId: invoiceId, details: { wasEdited } },
          { businessId: actor.businessId, userId: actor.userId, action: "journal.posted", entityType: "JournalEntry", entityId: entry.id, details: { invoiceId } },
        ],
      });
      return { ok: true, status: "APPROVED", issues } as const;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "An invoice with this supplier and invoice number is already approved. This looks like a duplicate: discard it." };
    }
    throw error;
  }
}

/** Deletes an invoice that is not in the books, and its file. Approved invoices can't be deleted. */
export async function discardInvoice(actor: Actor, invoiceId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const fileKey = await prisma.$transaction(async (tx) => {
    const current = await lockInvoice(tx, invoiceId, actor.businessId);
    if (!current) return { error: "Invoice not found" };
    if (current.status === "APPROVED") return { error: "Approved invoices are in the books and can't be discarded." };
    if (current.status === "PROCESSING") return { error: "Wait until the invoice has been read, then discard it." };
    const inv = await tx.invoice.delete({ where: { id: invoiceId }, select: { fileKey: true, fileName: true } });
    await tx.auditLog.create({
      data: { businessId: actor.businessId, userId: actor.userId, action: "invoice.discarded", entityType: "Invoice", entityId: invoiceId, details: { fileName: inv.fileName } },
    });
    return { fileKey: inv.fileKey };
  });
  if ("error" in fileKey) return { ok: false, error: fileKey.error! };
  // The row is gone, so the file is unreachable even if this delete fails.
  await deleteFile(fileKey.fileKey).catch((e) => console.error("discarded file not deleted", { invoiceId, error: String(e) }));
  return { ok: true };
}
