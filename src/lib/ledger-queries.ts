import "server-only";
import { prisma } from "@/lib/db";
import type { LedgerAccount } from "@/generated/prisma/enums";

export type AccountTotals = { account: LedgerAccount; debit: number; credit: number };

/** Debit and credit totals per account for a business, optionally within [start, end). */
export async function accountTotals(businessId: string, range?: { start: Date; end: Date }): Promise<AccountTotals[]> {
  // Parameterised query: values are sent separately from the SQL, never concatenated.
  const rows = range
    ? await prisma.$queryRaw<{ account: LedgerAccount; debit: bigint; credit: bigint }[]>`
        SELECT l.account, SUM(l.debit)::bigint AS debit, SUM(l.credit)::bigint AS credit
        FROM "LedgerLine" l JOIN "JournalEntry" e ON e.id = l."entryId"
        WHERE e."businessId" = ${businessId} AND e.date >= ${range.start} AND e.date < ${range.end}
        GROUP BY l.account`
    : await prisma.$queryRaw<{ account: LedgerAccount; debit: bigint; credit: bigint }[]>`
        SELECT l.account, SUM(l.debit)::bigint AS debit, SUM(l.credit)::bigint AS credit
        FROM "LedgerLine" l JOIN "JournalEntry" e ON e.id = l."entryId"
        WHERE e."businessId" = ${businessId}
        GROUP BY l.account`;
  // Sums of 32-bit paise fit comfortably in a JS number (exact below 2^53).
  return rows.map((r) => ({ account: r.account, debit: Number(r.debit), credit: Number(r.credit) }));
}
