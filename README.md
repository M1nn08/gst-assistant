# GST Assistant

AI-assisted GST bookkeeping for small Indian shops. The owner uploads a photo or PDF of an invoice, an AI model reads it, code checks every number, the owner reviews and approves it, and only then is it posted to a double-entry ledger that feeds a monthly GST summary and CSV export.

**Status:** MVP built and tested locally. It is **not deployed yet**, there is no live link, and no real shop has used it. Live AI extraction has not been run end to end yet either (see [What has and hasn't been verified](#what-has-and-hasnt-been-verified)).

> The monthly summary is an internal bookkeeping estimate. It is **not a GST return**, the app files nothing with the GST portal, and it does not claim statutory compliance. Confirm figures with an accountant.

![Review screen catching a wrong total and an unclear date on an invented sample invoice](docs/screenshots/review.png)

*Invented sample invoice. For this screenshot the AI step was replaced by a stand-in that returned a deliberately wrong total, to show the checks at work.*

## The problem

Small shops get dozens of paper and WhatsApp invoices a month. Typing them into accounting software is slow, and mistakes in GSTINs, tax splits or totals surface only when the accountant files the return.

## Features

1. **Accounts.** Email and password sign-up and sign-in (Better Auth). Passwords are stored as scrypt hashes; sign-in and sign-up are rate limited.
2. **Business profile.** Name, GSTIN and address. The GSTIN's **format, state code and checksum** are validated. This is *not* verification against government records: the app never contacts the GST portal.
3. **Invoice upload.** JPEG, PNG, WebP or PDF up to 10 MB, checked by file signature (not just the extension). Files go to private storage (local disk in development, any S3-compatible bucket such as Cloudflare R2 in production), never into PostgreSQL. Exact duplicates are refused. Files are served only to their owner.
4. **AI extraction.** Claude (`claude-opus-5-5` by default) reads the document into a typed schema with structured output. Missing values stay empty; the model is told never to guess and to list fields it found hard to read. The raw output is stored unchanged for review.
5. **Code checks.** Every extraction is checked: required fields, GSTIN checksums, purchase versus sale, line sums, grand total and round-off, CGST+SGST versus IGST by place of supply, bill-of-supply rules, line tax, valid GST rates for the invoice date, future or very old dates, and duplicate supplier invoice numbers.
6. **Review screen.** Document beside the form, problems highlighted, uncertain fields flagged, line items editable. **Nothing is approved automatically.** Approval is refused while errors remain or until the owner confirms the uncertain fields.
7. **Double-entry ledger.** Approval posts one balanced journal entry (purchases or sales, input or output CGST/SGST/IGST, creditors or debtors, round-off). PostgreSQL itself enforces balance, one-sided lines and immutability; approved invoices are locked.
8. **Monthly GST summary and CSV.** Sales, purchases, output and input tax by type, and an estimated net figure, computed from the ledger and cross-checked against invoice-wise rows. CSV export with spreadsheet-formula protection.

![Monthly summary for an invented shop](docs/screenshots/summary.png)

## Architecture

```mermaid
flowchart LR
  U[Shop owner's browser] -->|upload| API[POST /api/invoices]
  API -->|bytes| S[(Private file storage<br/>local disk or S3/R2)]
  API -->|row: UPLOADED| DB[(PostgreSQL)]
  API -.->|after response| P[processInvoice]
  P -->|document| AI[Claude API<br/>structured output]
  P -->|code checks| DB
  DB -->|NEEDS_REVIEW| R[Review screen]
  R -->|owner approves| L[Journal entry + ledger lines<br/>DB-enforced balance]
  L --> SUM[Monthly summary + CSV]
```

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router, Server Actions, `proxy.ts`), React 19, TypeScript, Tailwind CSS 4 |
| Database | PostgreSQL 17, Prisma 7 with the `pg` driver adapter |
| Auth | Better Auth 1.7 (email and password, database sessions) |
| AI | Anthropic TypeScript SDK, structured output validated with zod |
| Files | Local disk or S3-compatible bucket via `@aws-sdk/client-s3`; images resized with sharp before AI |
| Tests | Vitest (unit and database integration), GitHub Actions |

Key code:

| Path | What it does |
| --- | --- |
| `prisma/schema.prisma`, `prisma/migrations/` | Data model; migrations add the ledger triggers and CHECK constraints |
| `src/lib/gstin.ts` | GSTIN normalisation, format, state code and checksum |
| `src/lib/storage.ts`, `src/lib/upload-validation.ts`, `src/lib/invoice-upload.ts` | Upload checks and storage; a failed database write removes the stored file |
| `src/lib/ai.ts` | The only module that calls the AI |
| `src/lib/process-invoice.ts` | Claims an invoice, extracts, checks, saves as `NEEDS_REVIEW` |
| `src/lib/checks.ts` | All code checks on extracted data |
| `src/lib/review.ts` | Saving corrections, approval and posting in one transaction |
| `src/lib/ledger.ts` | Builds balanced journal lines |
| `src/lib/summary.ts`, `src/lib/summary-queries.ts` | Monthly summary and CSV |

### Design decisions

- **Money is integer paise** (`Int`), never floats. The `Int` column caps one amount at ₹2,14,74,836.47, which is far above a small shop's invoice; larger values are rejected by the checks.
- **AI reads, code verifies, a person approves.** AI output never reaches the ledger directly. The original AI output (`aiRaw`) is kept, and `wasEdited` records whether the owner changed anything.
- **The database guards the books.** A deferred constraint trigger rejects any journal entry whose debits and credits differ or that has fewer than two lines; triggers refuse updates and deletes on ledger rows, audit rows and approved invoices. Approval of the same supplier invoice twice is blocked by a unique key.
- **Idempotent processing.** Extraction claims an invoice with a conditional update, so double clicks or retries can't process it twice. Approval locks the invoice row (`SELECT … FOR UPDATE`).
- **Background work with `after()`.** Extraction runs after the upload response on the same server. This is simple but not a durable queue: if the server stops mid-extraction the invoice stays `PROCESSING`, and after 10 minutes the owner can retry it from the invoice page. A long-lived Node.js host suits this better than short-lived serverless functions.

## Run it locally

Requirements: Node.js 22 or newer (CI uses 24), Docker.

```bash
git clone https://github.com/M1nn08/gst-assistant.git
cd gst-assistant
npm ci

# 1. Database
docker compose up -d
docker compose exec db createdb -U gst gst_test   # separate database for tests

# 2. Settings
cp .env.example .env
# Set BETTER_AUTH_SECRET (openssl rand -base64 32).
# Set ANTHROPIC_API_KEY to read invoices with AI; without it, uploads work
# but each invoice is marked failed with "AI extraction is not configured".

# 3. Schema
npx prisma generate
npx prisma migrate deploy

# 4. Start
npm run dev   # http://localhost:3000
```

### Environment variables

All are listed with comments in [`.env.example`](.env.example). Never commit `.env`.

| Variable | Needed for | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Always | PostgreSQL connection string |
| `BETTER_AUTH_SECRET` | Always | Random, different in every environment |
| `BETTER_AUTH_URL` | Always | Public base URL; `https://` turns on secure cookies |
| `STORAGE_DRIVER` | Always | `local` or `s3` |
| `LOCAL_UPLOAD_DIR` | `local` | Defaults to `./uploads` (gitignored) |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | `s3` | For R2, `S3_ENDPOINT` is `https://<account-id>.r2.cloudflarestorage.com` and `S3_REGION` is `auto`. Keep the bucket private |
| `ANTHROPIC_API_KEY` | AI extraction | Set a monthly spend limit on the account |
| `AI_MODEL` | Optional | Defaults to `claude-opus-5-5` |
| `TEST_DATABASE_URL` | Tests | A disposable database; database tests are skipped when empty |

### Changing the schema

`prisma migrate dev` needs an interactive terminal. The workflow used here is:

```bash
# after editing prisma/schema.prisma
mkdir prisma/migrations/<timestamp>_<name>
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script \
  > prisma/migrations/<timestamp>_<name>/migration.sql
npx prisma migrate deploy
```

## Tests and CI

```bash
npm run lint
npm run typecheck   # generates route types, then tsc
npm test            # unit tests, plus database tests when TEST_DATABASE_URL is set
npm run build
```

The tests cover GSTIN checksums, money parsing, upload signatures, every code check, ledger posting, the summary and CSV, and, against a real PostgreSQL database, processing (with a stand-in for the AI call), review and approval, duplicate and cross-business protection, and the database triggers. Tests never call the real AI API.

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and push to `main`: install, Prisma generate, lint, typecheck, tests against a PostgreSQL 17 service, a check that migrations match the schema, and a production build.

## Deployment

Not deployed yet. The intended setup is a long-lived Node.js web service with managed PostgreSQL (with automatic backups) and a private R2 bucket:

- Build: `npm ci && npx prisma generate && npm run build`
- Before each release: `npx prisma migrate deploy` (never `migrate dev` or `migrate reset` in production)
- Start: `npm start`
- Set every variable above with production values, a new `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` set to the public `https://` address, and `STORAGE_DRIVER=s3`.
- After deploying, test the live site by hand: sign up, add a business, upload an invented invoice, approve it, check the summary and CSV.

## What has and hasn't been verified

| Area | Status |
| --- | --- |
| Sign-up, sign-in, sign-out, business profile, upload, file access rules, review, approval, ledger, summary, CSV | Tested locally with automated tests and browser runs |
| Live AI extraction against the Claude API | **Not yet run**: no API key was available while building. The code, error handling and schema are unit tested; the full flow was tested with a stand-in extractor |
| S3/R2 storage driver | **Not yet run** against a real bucket; local storage is tested |
| Deployment | **Not done**: needs a hosting account, a managed database and a bucket |
| Real shop usage, demo video, results metrics | **Not done** |

## Limitations

- GSTINs are checked for format and checksum only, not against government records.
- The summary is an estimate. It does not apply ITC set-off order, blocked credits, reverse charge, credit carried forward from earlier months, or any return format (GSTR-1, GSTR-3B).
- Credit notes, debit notes and multi-page or multi-invoice documents are not supported.
- Place of supply is a single state code per invoice; exports, SEZ and other special cases are not modelled.
- Approved invoices can't be edited or reversed in the app yet (no reversing entries).
- Rate limits are kept in memory, so they reset on restart and aren't shared across servers.
- Background extraction uses `after()`, not a durable job queue (see design decisions).
- There is no "delete my account and data" button yet; deleting data needs manual database work.

## Privacy

Invoices contain names, addresses and phone numbers, which is personal data under India's Digital Personal Data Protection Act, 2023. Keep the storage bucket private, get each shop's written consent before storing their invoices, and use only invented sample invoices in screenshots, demos and public documentation. The app logs invoice ids and error types, never invoice contents.

## More documentation

- [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md): the original step-by-step build plan.
