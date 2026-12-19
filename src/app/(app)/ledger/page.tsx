import Link from "next/link";
import { Alert, Card, cx } from "@/components/ui";
import { prisma } from "@/lib/db";
import { ACCOUNTS } from "@/lib/ledger";
import { accountTotals } from "@/lib/ledger-queries";
import { formatPaise } from "@/lib/money";
import { formatDate, monthLabel, monthRange } from "@/lib/months";
import { requireBusiness } from "@/lib/session";

const ORDER = Object.keys(ACCOUNTS) as (keyof typeof ACCOUNTS)[];

export default async function LedgerPage({ searchParams }: PageProps<"/ledger">) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const month = typeof sp.month === "string" && monthRange(sp.month) ? sp.month : undefined;
  const range = month ? monthRange(month)! : undefined;

  const [totals, entries] = await Promise.all([
    accountTotals(business.id, range),
    prisma.journalEntry.findMany({
      where: { businessId: business.id, ...(range ? { date: { gte: range.start, lt: range.end } } : {}) },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 100,
      include: { lines: true },
    }),
  ]);
  const totalDebit = totals.reduce((a, t) => a + t.debit, 0);
  const totalCredit = totals.reduce((a, t) => a + t.credit, 0);
  const sorted = [...totals].sort((a, b) => ORDER.indexOf(a.account) - ORDER.indexOf(b.account));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Ledger</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Double-entry journal from approved invoices{month ? ` dated in ${monthLabel(month)}` : ""}. Posted entries can&apos;t be edited.
          </p>
        </div>
        <form action="/ledger" className="flex items-center gap-2 text-sm">
          <label htmlFor="month" className="text-zinc-600 dark:text-zinc-400">Month</label>
          <input id="month" name="month" type="month" defaultValue={month} className="rounded-md border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900" />
          <button type="submit" className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700">Show</button>
          {month && <Link href="/ledger" className="underline">All</Link>}
        </form>
      </div>

      <Card className="overflow-x-auto">
        <h2 className="mb-2 font-semibold">Trial balance</h2>
        {sorted.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Nothing posted yet. Approve an invoice to create its journal entry.</p>
        ) : (
          <>
            <table className="w-full max-w-2xl text-sm">
              <thead className="text-left text-xs text-zinc-500">
                <tr><th className="py-1 font-medium">Account</th><th className="py-1 font-medium">Type</th><th className="py-1 text-right font-medium">Debit</th><th className="py-1 text-right font-medium">Credit</th></tr>
              </thead>
              <tbody>
                {sorted.map((t) => (
                  <tr key={t.account} className="border-t border-zinc-100 dark:border-zinc-900">
                    <td className="py-1">{ACCOUNTS[t.account].name}</td>
                    <td className="py-1 text-xs text-zinc-500">{ACCOUNTS[t.account].type.toLowerCase()}</td>
                    <td className="py-1 text-right tabular-nums">{formatPaise(t.debit)}</td>
                    <td className="py-1 text-right tabular-nums">{formatPaise(t.credit)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-700">
                  <td className="py-1" colSpan={2}>Total</td>
                  <td className="py-1 text-right tabular-nums">{formatPaise(totalDebit)}</td>
                  <td className="py-1 text-right tabular-nums">{formatPaise(totalCredit)}</td>
                </tr>
              </tbody>
            </table>
            <div className="mt-3 max-w-2xl">
              {totalDebit === totalCredit ? (
                <Alert kind="success">Debits equal credits.</Alert>
              ) : (
                <Alert>Debits and credits differ by {formatPaise(totalDebit - totalCredit)}. This should never happen; report it.</Alert>
              )}
            </div>
          </>
        )}
      </Card>

      {entries.length > 0 && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-zinc-200 text-left text-xs uppercase text-zinc-500 dark:border-zinc-800">
              <tr><th className="px-4 py-2 font-medium">Date</th><th className="px-4 py-2 font-medium">Account</th><th className="px-4 py-2 text-right font-medium">Debit</th><th className="px-4 py-2 text-right font-medium">Credit</th></tr>
            </thead>
            {entries.map((e) => (
              <tbody key={e.id} className="border-b border-zinc-200 dark:border-zinc-800">
                <tr className="bg-zinc-50 dark:bg-zinc-900">
                  <td className="px-4 py-1.5 whitespace-nowrap">{formatDate(e.date)}</td>
                  <td className="px-4 py-1.5" colSpan={3}>
                    <Link href={`/invoices/${e.invoiceId}`} className="hover:underline">{e.memo}</Link>
                  </td>
                </tr>
                {[...e.lines].sort((a, b) => b.debit - a.debit).map((l) => (
                  <tr key={l.id}>
                    <td />
                    <td className={cx("px-4 py-1", l.credit > 0 && "pl-10")}>{ACCOUNTS[l.account].name}</td>
                    <td className="px-4 py-1 text-right tabular-nums">{l.debit ? formatPaise(l.debit) : ""}</td>
                    <td className="px-4 py-1 text-right tabular-nums">{l.credit ? formatPaise(l.credit) : ""}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </Card>
      )}
    </div>
  );
}
