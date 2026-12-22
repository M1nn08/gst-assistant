/**
 * Double-entry posting rules for approved invoices.
 *
 * Every approved invoice becomes one journal entry whose debits equal its
 * credits. Amounts are paise.
 *
 * Purchase of ₹10,000 + 18% GST from a supplier in the same state:
 *   Dr Purchases            10,000
 *   Dr Input CGST              900
 *   Dr Input SGST              900
 *       Cr Accounts payable         11,800
 *
 * A sale is the mirror image: Dr Accounts receivable (total); Cr Sales and
 * Cr Output CGST / SGST / IGST.
 *
 * When the printed total differs from taxable value + tax by up to ₹1
 * (rounding to whole rupees), a Round-off line takes the difference.
 * Larger differences are refused: the checks block such invoices first.
 *
 * Only invoices approved by the owner are posted (never raw AI output),
 * credit and debit notes are not supported, and posted entries are never
 * edited: the database refuses updates and deletes.
 */
import type { LedgerAccount } from "@/generated/prisma/enums";

export type AccountType = "ASSET" | "LIABILITY" | "INCOME" | "EXPENSE";

/** Account classification, used to order and label the ledger. Round-off is income when credited, expense when debited. */
export const ACCOUNTS: Record<LedgerAccount, { name: string; type: AccountType }> = {
  PURCHASES: { name: "Purchases", type: "EXPENSE" },
  SALES: { name: "Sales", type: "INCOME" },
  INPUT_CGST: { name: "Input CGST", type: "ASSET" },
  INPUT_SGST: { name: "Input SGST", type: "ASSET" },
  INPUT_IGST: { name: "Input IGST", type: "ASSET" },
  OUTPUT_CGST: { name: "Output CGST", type: "LIABILITY" },
  OUTPUT_SGST: { name: "Output SGST", type: "LIABILITY" },
  OUTPUT_IGST: { name: "Output IGST", type: "LIABILITY" },
  ACCOUNTS_PAYABLE: { name: "Accounts payable", type: "LIABILITY" },
  ACCOUNTS_RECEIVABLE: { name: "Accounts receivable", type: "ASSET" },
  ROUND_OFF: { name: "Round-off", type: "EXPENSE" },
};

export type JournalLine = { account: LedgerAccount; debit: number; credit: number };

export type PostableInvoice = {
  direction: "PURCHASE" | "SALE";
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
};

export const MAX_ROUND_OFF_PAISE = 100;

export class UnbalancedEntryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnbalancedEntryError";
  }
}

const dr = (account: LedgerAccount, amount: number): JournalLine => ({ account, debit: amount, credit: 0 });
const cr = (account: LedgerAccount, amount: number): JournalLine => ({ account, debit: 0, credit: amount });

export function buildJournalLines(inv: PostableInvoice): JournalLine[] {
  for (const [key, value] of Object.entries(inv)) {
    if (typeof value === "number" && (!Number.isSafeInteger(value) || value < 0)) {
      throw new UnbalancedEntryError(`${key} must be a non-negative whole number of paise`);
    }
  }
  const tax = inv.cgst + inv.sgst + inv.igst;
  const roundOff = inv.total - (inv.taxableValue + tax);
  if (Math.abs(roundOff) > MAX_ROUND_OFF_PAISE) {
    throw new UnbalancedEntryError(`Total differs from taxable value + tax by ${roundOff} paise, more than the ₹1 round-off allowed`);
  }

  const lines: JournalLine[] =
    inv.direction === "PURCHASE"
      ? [
          dr("PURCHASES", inv.taxableValue),
          dr("INPUT_CGST", inv.cgst),
          dr("INPUT_SGST", inv.sgst),
          dr("INPUT_IGST", inv.igst),
          roundOff > 0 ? dr("ROUND_OFF", roundOff) : cr("ROUND_OFF", -roundOff),
          cr("ACCOUNTS_PAYABLE", inv.total),
        ]
      : [
          dr("ACCOUNTS_RECEIVABLE", inv.total),
          roundOff < 0 ? dr("ROUND_OFF", -roundOff) : cr("ROUND_OFF", roundOff),
          cr("SALES", inv.taxableValue),
          cr("OUTPUT_CGST", inv.cgst),
          cr("OUTPUT_SGST", inv.sgst),
          cr("OUTPUT_IGST", inv.igst),
        ];

  const posted = lines.filter((l) => l.debit !== 0 || l.credit !== 0);
  assertBalanced(posted);
  return posted;
}

export function assertBalanced(lines: JournalLine[]) {
  if (lines.length < 2) throw new UnbalancedEntryError("A journal entry needs at least two lines");
  let debits = 0;
  let credits = 0;
  for (const l of lines) {
    if (l.debit < 0 || l.credit < 0 || (l.debit === 0) === (l.credit === 0)) {
      throw new UnbalancedEntryError("Each line must be either a debit or a credit, and positive");
    }
    debits += l.debit;
    credits += l.credit;
  }
  if (debits !== credits) throw new UnbalancedEntryError(`Debits ${debits} ≠ credits ${credits}`);
}
