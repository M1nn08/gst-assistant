"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireBusiness } from "@/lib/session";
import { processInvoice } from "@/lib/process-invoice";
import { isStaleProcessing } from "@/lib/invoice-status";
import { parseReviewPayload, type FieldErrors } from "@/lib/review-input";
import { discardInvoice, saveReview } from "@/lib/review";
import type { Issue } from "@/lib/checks";

export type ReviewActionState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: FieldErrors;
  issues?: Issue[];
};

export async function submitReview(invoiceId: string, payloadJson: string, approve: boolean): Promise<ReviewActionState> {
  const { user, business } = await requireBusiness();
  let raw: unknown;
  try {
    raw = JSON.parse(payloadJson);
  } catch {
    return { error: "The form could not be read. Reload the page and try again." };
  }
  const parsed = parseReviewPayload(raw);
  if (!parsed.ok) return { error: "Some values are not valid.", fieldErrors: parsed.errors };

  const result = await saveReview(
    { businessId: business.id, userId: user.id, business: { gstin: business.gstin, stateCode: business.stateCode } },
    invoiceId,
    parsed.value,
    approve,
  );
  revalidatePath("/invoices");
  revalidatePath(`/invoices/${invoiceId}`);
  if (!result.ok) return { error: result.error, issues: result.issues };
  if (result.status === "APPROVED") {
    revalidatePath("/dashboard");
    revalidatePath("/ledger");
    return { ok: true, message: "Approved and posted to the ledger.", issues: result.issues };
  }
  return { ok: true, message: "Corrections saved.", issues: result.issues };
}

export async function discard(invoiceId: string): Promise<ReviewActionState> {
  const { user, business } = await requireBusiness();
  const result = await discardInvoice(
    { businessId: business.id, userId: user.id, business: { gstin: business.gstin, stateCode: business.stateCode } },
    invoiceId,
  );
  if (!result.ok) return { error: result.error };
  revalidatePath("/invoices");
  redirect("/invoices");
}

export async function retryExtraction(invoiceId: string): Promise<ReviewActionState> {
  const { business } = await requireBusiness();
  const invoice = await prisma.invoice.findFirst({ where: { id: invoiceId, businessId: business.id }, select: { status: true, updatedAt: true } });
  if (!invoice) return { error: "Invoice not found" };
  const stale = isStaleProcessing(invoice.status, invoice.updatedAt);
  if (invoice.status !== "FAILED" && invoice.status !== "UPLOADED" && !stale) {
    return { error: "This invoice can't be read again right now." };
  }
  after(() => processInvoice(invoiceId));
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true, message: "Reading the invoice again…" };
}
