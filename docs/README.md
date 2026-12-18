# GST Assistant

AI-assisted GST bookkeeping for small shops. Upload an invoice photo; AI reads it, code checks the numbers, and the app records it in a double-entry ledger and builds a monthly GST summary.

**Status:** in development (project 1 of 3). Live link, demo video and results will be added here.

## Planned features

1. Sign up and add the business name and GSTIN (format and checksum validated)
2. Upload invoice photos or PDFs from a phone or laptop
3. AI extraction into a typed schema (supplier, invoice number, date, line items, CGST/SGST/IGST, total)
4. Rule-based checks: GSTIN checksum, totals, tax split, line sums, tax rates by date
5. Review screen for invoices that fail a check
6. Double-entry ledger with database-enforced constraints
7. Monthly GST summary and CSV export

## Tech stack

Next.js 16 · TypeScript · Tailwind CSS · PostgreSQL · Prisma 7 · Better Auth · AI SDK · Cloudflare R2 · Vitest · GitHub Actions

## Build guide

The full step-by-step plan is in [BUILD_GUIDE.md](BUILD_GUIDE.md).

## Note

The GST summary is a bookkeeping estimate, not a tax filing. Confirm figures with an accountant.
