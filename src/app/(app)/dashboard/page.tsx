import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { todayInIndia } from "@/lib/checks";
import { prisma } from "@/lib/db";
import { formatPaise } from "@/lib/money";
import { formatDate, monthLabel, monthRange, shiftMonth } from "@/lib/months";
import { requireBusiness } from "@/lib/session";
import { monthlySummary } from "@/lib/summary-queries";

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Card>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{formatPaise(value)}</p>
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </Card>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const { business } = await requireBusiness();
  const sp = await searchParams;
  const month = typeof sp.month === "string" && monthRange(sp.month) ? sp.month : todayInIndia().slice(0, 7);

  const [data, pending] = await Promise.all([
    monthlySummary(business.id, month),
    prisma.invoice.count({ where: { businessId: business.id, status: { in: ["UPLOADED", "PROCESSING", "NEEDS_REVIEW"] } } }),
  ]);
  const { summary: s, rows, agrees } = data!;
  const net = s.netTax;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">GST summary · {monthLabel(month)}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{business.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={`/dashboard?month=${shiftMonth(month, -1)}`} className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700">← Previous</Link>
          <form action="/dashboard" className="flex items-center gap-2">
            <label htmlFor="month" className="sr-only">Month</label>
            <input id="month" name="month" type="month" defaultValue={month} className="rounded-md border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900" />
            <button type="submit" className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700">Show</button>
          </form>
          <Link href={`/dashboard?month=${shiftMonth(month, 1)}`} className="rounded-md border border-zinc-300 px-2 py-1 dark:border-zinc-700">Next →</Link>
          {/* A plain link: the file download is a GET route, not a page. */}
          <a href={`/api/export?month=${month}`} download className="rounded-md bg-emerald-700 px-3 py-1 font-medium text-white hover:bg-emerald-800">Download CSV</a>
        </div>
      </div>

      <Alert kind="info">
        Internal estimate from invoices you have reviewed and approved. This is not a GST return and nothing is filed with the GST portal. Credit set-off rules, reverse charge, blocked credits and carry-forward are not applied; check with your accountant before filing.
      </Alert>

      {pending > 0 && (
        <Alert kind="warning">
          {pending} invoice{pending === 1 ? " is" : "s are"} not approved yet and {pending === 1 ? "is" : "are"} not counted. <Link href="/invoices?status=NEEDS_REVIEW" className="underline">Review invoices</Link>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Sales (taxable)" value={s.salesTaxable} />
        <Stat label="Purchases (taxable)" value={s.purchasesTaxable} />
        <Stat label="Output GST (on sales)" value={s.outputTax} />
        <Stat label="Input GST (on purchases)" value={s.inputTax} />
        <Stat
          label={net >= 0 ? "Net GST, estimated payable" : "Net GST, estimated credit"}
          value={Math.abs(net)}
          hint="Output GST minus input GST"
        />
      </div>

      <Card className="overflow-x-auto">
        <h2 className="mb-2 font-semibold">Tax by type</h2>
        <table className="w-full max-w-xl text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr><th className="py-1 font-medium">Tax</th><th className="py-1 text-right font-medium">Output (sales)</th><th className="py-1 text-right font-medium">Input (purchases)</th><th className="py-1 text-right font-medium">Difference</th></tr>
          </thead>
          <tbody>
            {([["CGST", s.outputCgst, s.inputCgst], ["SGST", s.outputSgst, s.inputSgst], ["IGST", s.outputIgst, s.inputIgst]] as const).map(([name, out, inp]) => (
              <tr key={name} className="border-t border-zinc-100 dark:border-zinc-900">
                <td className="py-1">{name}</td>
                <td className="py-1 text-right tabular-nums">{formatPaise(out)}</td>
                <td className="py-1 text-right tabular-nums">{formatPaise(inp)}</td>
                <td className="py-1 text-right tabular-nums">{formatPaise(out - inp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="overflow-x-auto">
        <h2 className="mb-2 font-semibold">Approved invoices in {monthLabel(month)}</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">No approved invoices dated in this month. <Link href="/upload" className="underline">Upload an invoice</Link></p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr>
                <th className="py-1 font-medium">Date</th><th className="py-1 font-medium">Number</th><th className="py-1 font-medium">Type</th><th className="py-1 font-medium">Party</th>
                <th className="py-1 text-right font-medium">Taxable</th><th className="py-1 text-right font-medium">CGST</th><th className="py-1 text-right font-medium">SGST</th><th className="py-1 text-right font-medium">IGST</th><th className="py-1 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-zinc-100 dark:border-zinc-900">
                  <td className="py-1 whitespace-nowrap">{formatDate(r.invoiceDate ? new Date(`${r.invoiceDate}T00:00:00Z`) : null)}</td>
                  <td className="py-1">{r.invoiceNumber}</td>
                  <td className="py-1">{r.direction === "SALE" ? "Sale" : "Purchase"}</td>
                  <td className="py-1">{r.partyName ?? "—"}{r.partyGstin && <span className="block text-xs text-zinc-500">{r.partyGstin}</span>}</td>
                  <td className="py-1 text-right tabular-nums">{formatPaise(r.taxableValue)}</td>
                  <td className="py-1 text-right tabular-nums">{formatPaise(r.cgst)}</td>
                  <td className="py-1 text-right tabular-nums">{formatPaise(r.sgst)}</td>
                  <td className="py-1 text-right tabular-nums">{formatPaise(r.igst)}</td>
                  <td className="py-1 text-right tabular-nums">{formatPaise(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!agrees && (
          <div className="mt-3"><Alert>The invoice rows don&apos;t add up to the ledger totals for this month. Check the <Link href={`/ledger?month=${month}`} className="underline">ledger</Link>.</Alert></div>
        )}
      </Card>
    </div>
  );
}
