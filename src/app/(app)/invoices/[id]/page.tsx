import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { StatusBadge } from "@/components/status-badge";
import { Alert, Card } from "@/components/ui";
import type { Issue } from "@/lib/checks";
import { prisma } from "@/lib/db";
import { ACCOUNTS } from "@/lib/ledger";
import { formatPaise, paiseToRupeeString } from "@/lib/money";
import { formatDate } from "@/lib/months";
import { isStaleProcessing } from "@/lib/invoice-status";
import type { ReviewPayload } from "@/lib/review-input";
import { requireBusiness } from "@/lib/session";
import { FailedInvoiceActions } from "./invoice-actions";
import { ReviewForm } from "./review-form";

export default async function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  const { business } = await requireBusiness();
  const { id } = await params;
  // Scoped to the business: another shop's invoice id gives a 404.
  const invoice = await prisma.invoice.findFirst({
    where: { id, businessId: business.id },
    include: {
      lines: { orderBy: { position: "asc" } },
      journalEntry: { include: { lines: true } },
    },
  });
  if (!invoice) notFound();

  const fileUrl = `/api/files/${invoice.id}`;
  const stale = isStaleProcessing(invoice.status, invoice.updatedAt);
  const busy = (invoice.status === "UPLOADED" || invoice.status === "PROCESSING") && !stale;

  const payload: ReviewPayload = {
    direction: invoice.direction,
    documentType: invoice.documentType ?? "TAX_INVOICE",
    supplierName: invoice.supplierName ?? "",
    supplierGstin: invoice.supplierGstin ?? "",
    buyerName: invoice.buyerName ?? "",
    buyerGstin: invoice.buyerGstin ?? "",
    invoiceNumber: invoice.invoiceNumber ?? "",
    invoiceDate: invoice.invoiceDate?.toISOString().slice(0, 10) ?? "",
    placeOfSupply: invoice.placeOfSupply ?? "",
    taxableValue: paiseToRupeeString(invoice.taxableValue),
    cgst: paiseToRupeeString(invoice.cgst),
    sgst: paiseToRupeeString(invoice.sgst),
    igst: paiseToRupeeString(invoice.igst),
    roundOff: paiseToRupeeString(invoice.roundOff),
    total: paiseToRupeeString(invoice.total),
    lines: invoice.lines.map((l) => ({
      description: l.description,
      hsnCode: l.hsnCode ?? "",
      quantity: l.quantity == null ? "" : String(l.quantity),
      unit: l.unit ?? "",
      unitPrice: paiseToRupeeString(l.unitPrice),
      taxRate: l.taxRate == null ? "" : String(l.taxRate),
      taxableValue: paiseToRupeeString(l.taxableValue),
      taxAmount: paiseToRupeeString(l.taxAmount),
    })),
    confirmedUncertain: false,
  };

  return (
    <div className="flex flex-col gap-4">
      <AutoRefresh active={busy} />
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/invoices" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">← Invoices</Link>
        <h1 className="truncate text-xl font-semibold">{invoice.invoiceNumber ? `Invoice ${invoice.invoiceNumber}` : invoice.fileName}</h1>
        <StatusBadge status={stale ? "FAILED" : invoice.status} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="flex min-h-[420px] flex-col p-2">
          {invoice.mimeType === "application/pdf" ? (
            <iframe src={fileUrl} title="Invoice document" className="h-[75vh] w-full flex-1 rounded" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked file; next/image would proxy it
            <img src={fileUrl} alt="Uploaded invoice" className="max-h-[75vh] w-full rounded object-contain" />
          )}
          <a href={fileUrl} target="_blank" rel="noopener" className="mt-2 text-center text-xs text-zinc-600 underline dark:text-zinc-400">
            Open {invoice.fileName} in a new tab
          </a>
        </Card>

        <Card>
          {busy && <Alert kind="info">Reading the invoice. This usually takes under a minute; the page updates by itself.</Alert>}
          {(invoice.status === "FAILED" || stale) && (
            <div className="flex flex-col gap-3">
              <Alert>{stale ? "Reading this invoice was interrupted." : invoice.errorMessage ?? "Reading this invoice failed."}</Alert>
              <FailedInvoiceActions invoiceId={invoice.id} canRetry />
            </div>
          )}
          {(invoice.status === "NEEDS_REVIEW" || invoice.status === "APPROVED") && (
            <ReviewForm
              invoiceId={invoice.id}
              initial={payload}
              initialIssues={(invoice.issues as Issue[] | null) ?? []}
              uncertainFields={invoice.uncertainFields}
              readOnly={invoice.status === "APPROVED"}
            />
          )}
        </Card>
      </div>

      {invoice.journalEntry && (
        <Card>
          <h2 className="mb-1 font-semibold">Journal entry</h2>
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
            {formatDate(invoice.journalEntry.date)} · {invoice.journalEntry.memo}. Approved {invoice.approvedAt?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
            {invoice.wasEdited ? " after corrections." : " as read by the AI."}
          </p>
          <table className="w-full max-w-xl text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr><th className="py-1 font-medium">Account</th><th className="py-1 text-right font-medium">Debit</th><th className="py-1 text-right font-medium">Credit</th></tr>
            </thead>
            <tbody>
              {invoice.journalEntry.lines.map((l) => (
                <tr key={l.id} className="border-t border-zinc-100 dark:border-zinc-900">
                  <td className={l.credit ? "py-1 pl-6" : "py-1"}>{ACCOUNTS[l.account].name}</td>
                  <td className="py-1 text-right tabular-nums">{l.debit ? formatPaise(l.debit) : ""}</td>
                  <td className="py-1 text-right tabular-nums">{l.credit ? formatPaise(l.credit) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
