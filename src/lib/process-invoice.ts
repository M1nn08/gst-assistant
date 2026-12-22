import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { readFile } from "@/lib/storage";
import { ExtractionError, extractInvoice as defaultExtract, type ExtractInvoice } from "@/lib/ai";
import { runAllChecks, todayInIndia, type Issue } from "@/lib/checks";
import { fromExtraction, inferDirection, type InvoiceData } from "@/lib/invoice-data";

import { STALE_PROCESSING_MS } from "@/lib/invoice-status";

/** Finds an earlier invoice of the same business with the same supplier and invoice number. */
async function findDuplicate(invoiceId: string, businessId: string, d: InvoiceData) {
  if (!d.invoiceNumber || (!d.supplierGstin && !d.supplierName)) return null;
  return prisma.invoice.findFirst({
    where: {
      businessId,
      id: { not: invoiceId },
      status: { in: ["NEEDS_REVIEW", "APPROVED"] },
      invoiceNumber: { equals: d.invoiceNumber, mode: "insensitive" },
      ...(d.supplierGstin ? { supplierGstin: d.supplierGstin } : { supplierName: { equals: d.supplierName!, mode: "insensitive" } }),
    },
    select: { id: true, status: true },
  });
}

export function linesForDb(d: InvoiceData) {
  return d.lines.map((l, position) => ({ position, ...l }));
}

export function fieldsForDb(d: InvoiceData) {
  return {
    documentType: d.documentType,
    supplierName: d.supplierName,
    supplierGstin: d.supplierGstin?.slice(0, 15) ?? null,
    buyerName: d.buyerName,
    buyerGstin: d.buyerGstin?.slice(0, 15) ?? null,
    invoiceNumber: d.invoiceNumber,
    invoiceDate: d.invoiceDate ? new Date(`${d.invoiceDate}T00:00:00Z`) : null,
    placeOfSupply: d.placeOfSupply,
    taxableValue: d.taxableValue,
    cgst: d.cgst,
    sgst: d.sgst,
    igst: d.igst,
    roundOff: d.roundOff,
    total: d.total,
  };
}

/**
 * Reads an uploaded invoice with AI, runs the code checks and stores the
 * result for review. Never approves and never posts to the ledger: every
 * extraction waits for the owner on the review screen (status NEEDS_REVIEW).
 *
 * Safe to run twice: the first step atomically claims the invoice, and a
 * second run finds nothing to claim.
 */
export async function processInvoice(invoiceId: string, extract: ExtractInvoice = defaultExtract): Promise<void> {
  const claimed = await prisma.invoice.updateMany({
    where: {
      id: invoiceId,
      OR: [
        { status: { in: ["UPLOADED", "FAILED"] } },
        { status: "PROCESSING", updatedAt: { lt: new Date(Date.now() - STALE_PROCESSING_MS) } },
      ],
    },
    data: { status: "PROCESSING", errorMessage: null },
  });
  if (claimed.count === 0) return;

  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { business: { select: { gstin: true, stateCode: true } } },
  });

  try {
    const bytes = await readFile(invoice.fileKey);
    const { data: extracted, model } = await extract(bytes, invoice.mimeType);
    const aiRaw = extracted as unknown as Prisma.InputJsonValue;

    if (!extracted.isInvoice) {
      await prisma.invoice.update({
        where: { id: invoiceId },
        data: { status: "FAILED", aiRaw, aiModel: model, processedAt: new Date(), errorMessage: "This doesn't look like an invoice or bill." },
      });
      return;
    }

    const data = fromExtraction(extracted);
    const direction = inferDirection(data, invoice.business.gstin);
    const issues: Issue[] = runAllChecks(data, {
      business: invoice.business,
      direction,
      uncertainFields: extracted.uncertainFields,
      today: todayInIndia(),
    });
    const duplicate = await findDuplicate(invoiceId, invoice.businessId, data);
    if (duplicate) {
      issues.unshift({
        code: "duplicate",
        field: "invoiceNumber",
        severity: "error",
        message: `Looks like a duplicate of an invoice you already uploaded (${duplicate.status === "APPROVED" ? "approved" : "waiting for review"}). Discard one of them`,
      });
    }

    await prisma.$transaction([
      prisma.invoiceLine.deleteMany({ where: { invoiceId } }),
      prisma.invoice.update({
        where: { id: invoiceId },
        data: {
          ...fieldsForDb(data),
          direction,
          aiRaw,
          aiModel: model,
          uncertainFields: extracted.uncertainFields,
          issues: issues as unknown as Prisma.InputJsonValue,
          status: "NEEDS_REVIEW",
          processedAt: new Date(),
          errorMessage: null,
          lines: { create: linesForDb(data) },
        },
      }),
    ]);
  } catch (error) {
    const message =
      error instanceof ExtractionError ? error.message : "Something went wrong while reading the invoice. Retry.";
    // Log the invoice id and error type only, never invoice contents.
    console.error("invoice processing failed", {
      invoiceId,
      error: error instanceof Error ? `${error.name}: ${error instanceof ExtractionError ? error.message : "see stack"}` : "unknown",
    });
    if (!(error instanceof ExtractionError)) console.error(error);
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { status: "FAILED", errorMessage: message, processedAt: new Date() },
    });
  }
}
