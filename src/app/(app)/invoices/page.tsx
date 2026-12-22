import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { AutoRefresh } from "@/components/auto-refresh";
import { StatusBadge, STATUS_OPTIONS } from "@/components/status-badge";
import { Card, cx } from "@/components/ui";
import { prisma } from "@/lib/db";
import { formatPaise } from "@/lib/money";
import { formatDate, monthRange } from "@/lib/months";
import { requireBusiness } from "@/lib/session";

const VALID_STATUS = new Set(STATUS_OPTIONS.map((s) => s.value));

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && VALID_STATUS.has(sp.status) ? sp.status : undefined;
  const month = typeof sp.month === "string" ? sp.month : undefined;
  const range = month ? monthRange(month) : null;

  // Every query is scoped to the signed-in user's business.
  const where: Prisma.InvoiceWhereInput = {
    businessId: business.id,
    ...(status ? { status: status as Prisma.InvoiceWhereInput["status"] } : {}),
    ...(range ? { invoiceDate: { gte: range.start, lt: range.end } } : {}),
  };
  const [invoices, counts] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true, status: true, direction: true, fileName: true, supplierName: true, buyerName: true,
        invoiceNumber: true, invoiceDate: true, total: true, createdAt: true, errorMessage: true,
      },
    }),
    prisma.invoice.groupBy({ by: ["status"], where: { businessId: business.id }, _count: true }),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const busy = countOf("UPLOADED") + countOf("PROCESSING") > 0;

  const filterHref = (s?: string) => {
    const params = new URLSearchParams();
    if (s) params.set("status", s);
    if (month) params.set("month", month);
    const q = params.toString();
    return q ? `/invoices?${q}` : "/invoices";
  };

  return (
    <div className="flex flex-col gap-4">
      <AutoRefresh active={busy} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Invoices</h1>
          {countOf("NEEDS_REVIEW") > 0 && (
            <p className="text-sm text-amber-800 dark:text-amber-300">
              {countOf("NEEDS_REVIEW")} waiting for your review
            </p>
          )}
        </div>
        <Link href="/upload" className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
          Upload invoices
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href={filterHref()} className={cx("rounded-full border px-3 py-1", !status ? "border-emerald-700 bg-emerald-50 dark:bg-emerald-950" : "border-zinc-300 dark:border-zinc-700")}>
          All
        </Link>
        {STATUS_OPTIONS.map((s) => (
          <Link
            key={s.value}
            href={filterHref(s.value)}
            className={cx("rounded-full border px-3 py-1", status === s.value ? "border-emerald-700 bg-emerald-50 dark:bg-emerald-950" : "border-zinc-300 dark:border-zinc-700")}
          >
            {s.label} ({countOf(s.value)})
          </Link>
        ))}
        <form className="ml-auto flex items-center gap-2" action="/invoices">
          {status && <input type="hidden" name="status" value={status} />}
          <label htmlFor="month" className="text-zinc-600 dark:text-zinc-400">Invoice month</label>
          <input id="month" name="month" type="month" defaultValue={month} className="rounded-md border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900" />
          <button type="submit" className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700">Filter</button>
          {month && <Link href={status ? `/invoices?status=${status}` : "/invoices"} className="underline">Clear</Link>}
        </form>
      </div>

      {invoices.length === 0 ? (
        <Card className="text-center text-sm text-zinc-600 dark:text-zinc-400">
          {status || month ? "No invoices match these filters." : (
            <>No invoices yet. <Link href="/upload" className="font-medium text-emerald-700 underline">Upload your first invoice</Link>.</>
          )}
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 text-left text-xs uppercase text-zinc-500 dark:border-zinc-800">
              <tr>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Party</th>
                <th className="px-4 py-2 font-medium">Invoice no.</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 text-right font-medium">Total</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900">
                  <td className="px-4 py-2 whitespace-nowrap">{formatDate(inv.invoiceDate)}</td>
                  <td className="max-w-56 px-4 py-2">
                    <Link href={`/invoices/${inv.id}`} className="block truncate font-medium hover:underline">
                      {(inv.direction === "SALE" ? inv.buyerName : inv.supplierName) ?? inv.fileName}
                    </Link>
                    {inv.status === "FAILED" && inv.errorMessage && <span className="block truncate text-xs text-red-700 dark:text-red-400">{inv.errorMessage}</span>}
                  </td>
                  <td className="px-4 py-2">{inv.invoiceNumber ?? "—"}</td>
                  <td className="px-4 py-2">{inv.direction === "SALE" ? "Sale" : inv.direction === "PURCHASE" ? "Purchase" : "—"}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatPaise(inv.total)}</td>
                  <td className="px-4 py-2"><StatusBadge status={inv.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
