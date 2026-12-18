# GST Assistant build guide (project 1)

Dec 17, 2026 · @Mann Rana

## Overview

By about 7 January 2027, Mann will have a live web app. A shop owner photographs an invoice, AI reads it, code checks the numbers, and the app records it and builds a monthly GST summary. This guide takes him there step by step, assuming he is new to Next.js, PostgreSQL and Docker.

**What the MVP does**

1. A shop owner signs up and enters the business name, GSTIN and state.
2. They upload an invoice photo or PDF.
3. AI extracts the vendor, invoice number, date, line items and tax amounts.
4. Code checks the result: GSTIN format, totals that add up, a correct tax split.
5. A clean invoice goes into a double-entry ledger. A doubtful one waits on a review screen for the owner to fix.
6. A monthly summary shows sales, purchases, CGST, SGST, IGST and net tax, with CSV export.

**What is left for later projects**

- The job queue (project 2). In project 1, extraction runs right after the upload request finishes, using Next.js `after()`. Project 2 replaces this with a queue that survives crashes.
- The LLM gateway (project 3). In project 1, all AI calls go through one file, `src/lib/ai.ts`. Project 3 points that file at the gateway.
- Payments, bank reconciliation and real GST filing. The summary is a bookkeeping aid, not a tax return.

**Done means**

- [ ] Live at a public URL, with sign-up working
- [ ] 2 or 3 real shops have uploaded real invoices
- [ ] Tests run on every push through GitHub Actions
- [ ] README with screenshots, architecture diagram and a 2-minute demo video
- [ ] Numbers collected for the resume (invoices processed, accuracy, shops)

## Tools and accounts to set up first

Install these on day 1. Each one takes 5 to 15 minutes, and every later step depends on them.

| Tool or account | What it’s for | Check it works |
| --- | --- | --- |
| [Node.js](https://nodejs.org) 24 LTS | Runs JavaScript and TypeScript on the computer | `node -v` prints v24 or later |
| [Git](https://git-scm.com) | Tracks every change to the code | `git --version` |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Runs PostgreSQL locally without installing it | `docker --version` |
| [VS Code](https://code.visualstudio.com) | Code editor; add the Prisma, ESLint and Tailwind CSS extensions | Opens the project folder |
| [GitHub](https://github.com) account | Hosts the code, runs tests, shows his work to recruiters | Can sign in |
| AI provider API key (Google Gemini, OpenAI or Anthropic) | Reads invoice images | A key starting with the provider’s prefix |
| [Cloudflare](https://dash.cloudflare.com) account (R2 storage) | Stores invoice files once the app is deployed | Needed from Step 5’s deployment part only |

**Rules for API keys**

- Keys go in a file called `.env`, never in the code itself.
- `.env` is never committed to GitHub. A leaked key can be used by anyone and billed to Mann.
- Set a monthly spending limit in the AI provider’s dashboard before writing any code.

AI providers change model names and free-tier limits often. Mann should check the provider’s own pricing page and pick a current model that reads images. The model name goes in `.env` as `AI_MODEL`, so switching later is a one-line change.

## GitHub setup

The repository is part of the resume: recruiters open it, so a clean history of small, well-named commits matters as much as the code.

**One-time setup**

1. Tell Git who he is (once per computer):

   ```bash
   git config --global user.name "Mann Rana"
   git config --global user.email "his-github-email@example.com"
   ```
2. The repository already exists: [github.com/M1nn08/gst-assistant](https://github.com/M1nn08/gst-assistant) (public). It holds this guide in `docs/BUILD_GUIDE.md`, a starter README in `docs/README.md`, and a `.gitignore`. Step 1 clones it and builds the app inside it.
3. After Step 1, push the new app:

   ```bash
   git add -A
   git commit -m "feat: create Next.js app"
   git push
   ```

   When the app is live, move the README content to a root `README.md` and fill it in (see the finishing section).
4. Open `.gitignore` and make sure these lines are there (add any that are missing):

   ```
   .env*
   !.env.example
   /src/generated
   /uploads
   /eval
   ```

   `.env.example` lists every variable name with empty values, so others know what to set. It is safe to commit because it holds no secrets.

**Working habits**

- **One branch per step.** Before Step 3: `git checkout -b feat/auth`. When the step works, push the branch, open a pull request on GitHub, let the tests run, then merge. This shows recruiters he works the way teams do.
- **Small commits, clear messages.** Commit each time something works, with a prefix: `feat: upload invoices`, `fix: GSTIN check digit`, `test: tax split checks`, `docs: README screenshots`.
- **One GitHub issue per step.** Create issues for Steps 1 to 10 and close each from its pull request by writing `Closes #4` in the description.
- **Secrets for CI** go in the repository’s Settings → Secrets and variables → Actions, never in workflow files.

## Architecture and folder structure

The whole MVP is one Next.js app on one Node.js server, talking to three outside services. Keeping AI calls in one file and file access in one module is what lets projects 2 and 3 plug in later without rewrites.

```mermaid
flowchart TB
  B["Shop owner's browser<br/>phone or laptop"] --> API
  subgraph APP["Next.js app on one Node.js server"]
    P["Pages<br/>invoice list, review screen, monthly summary"]
    API["API routes<br/>upload, private file serving, CSV export"]
    PI["processInvoice()<br/>AI reads, code checks, ledger posts"]
    API --> PI
  end
  P --> DB[("PostgreSQL<br/>users, businesses, invoices, ledger")]
  API --> FS["File storage<br/>uploads/ locally, private R2 when live"]
  PI --> AI["AI provider<br/>only through src/lib/ai.ts"]
```

The upload route hands each invoice to `processInvoice()`, which also reads the file from storage and writes its results to PostgreSQL. Arrows show each part’s main dependency.

**Folder structure**

```
gst-assistant/
├── docker-compose.yml
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── scripts/eval-extraction.ts
├── src/
│   ├── app/
│   │   ├── (app)/            dashboard, invoices, invoices/[id], upload
│   │   ├── onboarding/
│   │   ├── sign-in/  sign-up/
│   │   └── api/              auth/[...all], invoices, files/[invoiceId], export
│   ├── generated/prisma/     made by prisma generate, not committed
│   └── lib/
│       ├── db.ts  auth.ts  auth-client.ts  session.ts
│       ├── gstin.ts  checks.ts  ledger.ts  summary.ts
│       ├── storage.ts  ai.ts  extraction-schema.ts
│       └── process-invoice.ts
└── .github/workflows/ci.yml
```

**Tech choices**

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Next.js 16, TypeScript, Tailwind CSS | Pages and API in one project; widely used at startups |
| Database | PostgreSQL 17 in Docker locally, managed when live | Transactions and constraints keep money data correct |
| Database access | Prisma 7 | Typed queries and migrations; version 8 is not yet supported by the auth library |
| Auth | Better Auth (email and password) | Maintained successor to Auth.js; users live in Mann’s own database |
| AI | AI SDK with one provider package | One interface for every provider, structured output with zod |
| Files | Local folder, then Cloudflare R2 | Same code for both, through `storage.ts` |
| Tests and CI | Vitest, GitHub Actions | Every push is checked automatically |

## Step 1: Create the Next.js app

Goal: a blank Next.js 16 app running at `http://localhost:3000` and pushed to GitHub. Time: about 1 hour.

1. Create the project:

   ```bash
   git clone https://github.com/M1nn08/gst-assistant.git
   cd gst-assistant
   npx create-next-app@latest .
   ```

   Accept the recommended defaults, and make sure **TypeScript, Tailwind CSS, App Router and the `src/` directory** are all on.
2. Start it:

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`. The Next.js welcome page means it works.
3. Replace `src/app/page.tsx` with a one-line home page (“GST Assistant: upload invoices, get your GST summary”).
4. Install the validation library used everywhere later:

   ```bash
   npm install zod
   ```
5. Commit and push (GitHub setup, point 3). If create-next-app replaced .gitignore, add back the lines from point 4.

**Four Next.js ideas to understand before moving on**

| Idea | What it means here |
| --- | --- |
| Folder = URL | `src/app/invoices/page.tsx` is the page at `/invoices` |
| `layout.tsx` | Wraps every page inside its folder; the place for the nav bar and the sign-in check |
| `route.ts` | An API endpoint, e.g. `src/app/api/invoices/route.ts` answers `POST /api/invoices` |
| Server vs client components | Files run on the server by default and can query the database directly. A file starting with `"use client"` runs in the browser and can use buttons, state and forms |

If these feel new, the free [Next.js Learn course](https://nextjs.org/learn) covers them in a few hours and is worth doing first.

## Step 2: PostgreSQL and Prisma

Goal: PostgreSQL running in Docker, with the business and invoice tables created by a Prisma migration. Time: 1 day.

**2a. Run PostgreSQL in Docker.** Create `docker-compose.yml` in the project root:

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_USER: gst
      POSTGRES_PASSWORD: gst
      POSTGRES_DB: gst
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:
```

Start it with `docker compose up -d`. The data survives restarts because of the `pgdata` volume.

**2b. Install Prisma 7.** Prisma 8 is only a release candidate and the auth library in Step 3 does not support it yet, so pin version 7 ([Prisma docs](https://www.prisma.io/docs/v7/prisma-orm/quickstart/postgresql), [Better Auth’s Prisma notes](https://better-auth.com/docs/adapters/prisma)):

```bash
npm install prisma@7 @types/pg --save-dev
npm install @prisma/client@7 @prisma/adapter-pg@7 pg dotenv
npx prisma init --datasource-provider postgresql --output ../src/generated/prisma
```

This creates `prisma/schema.prisma`, a `.env` file and a config file (`prisma7.config.ts` on Prisma 7.10 and later, `prisma.config.ts` before that). Put the local connection string in `.env`:

```
DATABASE_URL="postgresql://gst:gst@localhost:5432/gst"
```

**2c. One shared database client.** Create `src/lib/db.ts`. The `globalThis` trick stops Next.js from opening a new connection pool on every code reload in development:

```ts
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

**2d. The schema.** Add these below the `generator` and `datasource` blocks in `prisma/schema.prisma`. Users come from Step 3; the ledger comes in Step 9 as a second migration.

```prisma
enum InvoiceStatus {
  UPLOADED
  PROCESSING
  NEEDS_REVIEW
  APPROVED
  FAILED
}

enum InvoiceDirection {
  PURCHASE
  SALE
}

model Business {
  id        String    @id @default(cuid())
  userId    String    @unique
  name      String
  gstin     String    @unique
  stateCode String
  createdAt DateTime  @default(now())
  invoices  Invoice[]
}

model Invoice {
  id            String            @id @default(cuid())
  businessId    String
  business      Business          @relation(fields: [businessId], references: [id])
  status        InvoiceStatus     @default(UPLOADED)
  direction     InvoiceDirection?
  fileKey       String
  fileName      String
  mimeType      String
  fileHash      String
  supplierName  String?
  supplierGstin String?
  buyerGstin    String?
  invoiceNumber String?
  invoiceDate   DateTime?         @db.Date
  taxableValue  Int?              // paise
  cgst          Int?              // paise
  sgst          Int?              // paise
  igst          Int?              // paise
  total         Int?              // paise
  issues        Json?             // results of the Step 7 checks
  aiRaw         Json?             // what the AI returned, for debugging
  errorMessage  String?
  createdAt     DateTime          @default(now())
  updatedAt     DateTime          @updatedAt
  lines         InvoiceLine[]

  @@unique([businessId, fileHash])
  @@unique([businessId, supplierGstin, invoiceNumber])
  @@index([businessId, invoiceDate])
  @@index([businessId, status])
}

model InvoiceLine {
  id           String  @id @default(cuid())
  invoiceId    String
  invoice      Invoice @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
  description  String
  hsnCode      String?
  quantity     Float?
  taxRate      Float   // percent, e.g. 18
  taxableValue Int     // paise
  taxAmount    Int     // paise
}
```

Then create the tables:

```bash
npx prisma migrate dev --name init
npx prisma studio
```

Prisma Studio opens a browser view of the tables. Add a test business by hand to check it works.

**Three design decisions to be able to explain in interviews**

- **Money is stored as whole paise in integers.** Decimals in JavaScript drift (`0.1 + 0.2` is `0.30000000000000004`); integers never do. ₹1,180.50 is stored as `118050`.
- **Two unique constraints catch duplicates.** `fileHash` stops the same file being uploaded twice. `supplierGstin + invoiceNumber` stops the same invoice arriving as two different photos.
- **Indexes match the queries.** The invoice list filters by business and status; the monthly summary filters by business and date.

## Step 3: Authentication

Goal: sign up, sign in and sign out with email and password, and every app page blocked for signed-out visitors. Time: 1 to 2 days.

Use **Better Auth**. The Auth.js (NextAuth) team joined it in September 2025, and it stores users in Mann’s own PostgreSQL through Prisma ([announcement](https://better-auth.com/blog/authjs-joins-better-auth), [installation docs](https://better-auth.com/docs/installation)).

**3a. Install and configure**

```bash
npm install better-auth @better-auth/prisma-adapter
```

Add to `.env` (any random string of 32+ characters works as the secret; on Mac or Linux, `openssl rand -base64 32` makes one):

```
BETTER_AUTH_SECRET="<random 32+ characters>"
BETTER_AUTH_URL="http://localhost:3000"
```

Create `src/lib/auth.ts`:

```ts
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/db";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: { enabled: true },
});
```

**3b. Add the user tables.** Better Auth writes its models (User, Session, Account, Verification) into `schema.prisma`, then Prisma creates the tables:

```bash
npx auth@latest generate
npx prisma migrate dev --name auth
```

Now link businesses to users. In `schema.prisma`, add `user User @relation(fields: [userId], references: [id])` to `Business` and `business Business?` to `User`, then run `npx prisma migrate dev --name link-business-user`.

**3c. The API route and the browser client**

`src/app/api/auth/[...all]/route.ts`:

```ts
import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

export const { POST, GET } = toNextJsHandler(auth);
```

`src/lib/auth-client.ts`:

```ts
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
```

**3d. Sign-up and sign-in pages.** Build `src/app/sign-up/page.tsx` and `src/app/sign-in/page.tsx` as client components (`"use client"`) with simple forms. On submit they call `authClient.signUp.email({ name, email, password })` or `authClient.signIn.email({ email, password })`, show any error, and go to `/dashboard` on success.

**3e. Protect the app.** Create `src/lib/session.ts`:

```ts
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  return session.user;
}
```

Put every signed-in page inside a route group, `src/app/(app)/`, whose `layout.tsx` calls `requireUser()`. The brackets keep `(app)` out of the URL.

**The security rule that matters most:** a layout check protects pages, not API routes. **Every API route and server action also calls `requireUser()`, and every database query includes the user’s `businessId`.** Without that, one shop could read another shop’s invoices by guessing an ID.

Test it: sign up, check the new row in Prisma Studio, sign out, and confirm `/dashboard` sends you back to sign-in.

## Step 4: Business profile and GSTIN validation

Goal: after sign-up, the owner enters the business name and GSTIN; the app rejects malformed GSTINs and works out the state. Time: half a day.

**4a. GSTIN rules.** A GSTIN has 15 characters: a 2-digit state code, a 10-character PAN, an entity number, the letter Z, and a check character computed from the first 14 characters with a mod-36 method ([format and checksum](https://taxclue.in/tools/gstin-validator)). Maharashtra’s state code is 27, so Mumbai GSTINs start with `27`.

Create `src/lib/gstin.ts`:

```ts
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export function normalizeGstin(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function isValidGstin(raw: string): boolean {
  const g = normalizeGstin(raw);
  return GSTIN_RE.test(g) && gstinCheckChar(g.slice(0, 14)) === g[14];
}

export function stateCodeOf(gstin: string): string {
  return normalizeGstin(gstin).slice(0, 2);
}
```

This algorithm was checked against known GSTINs: `27AAPFU0939F1ZV` passes, and `27AAPFU0939F1ZW` (last character changed) fails. Step 15 turns these into automated tests.

A valid format does not prove the business is registered or active. That can only be confirmed on the official GST portal, so the app should say “format looks correct”, not “verified”.

**4b. The onboarding page.** Create `src/app/onboarding/page.tsx` with a form (business name, GSTIN) and a server action in `src/app/onboarding/actions.ts`:

```ts
"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { isValidGstin, normalizeGstin, stateCodeOf } from "@/lib/gstin";

const BusinessInput = z.object({
  name: z.string().trim().min(2, "Enter the business name"),
  gstin: z.string().transform(normalizeGstin).refine(isValidGstin, "This GSTIN is not valid"),
});

export async function createBusiness(formData: FormData) {
  const user = await requireUser();
  const parsed = BusinessInput.safeParse({
    name: formData.get("name"),
    gstin: formData.get("gstin"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  await prisma.business.create({
    data: { userId: user.id, ...parsed.data, stateCode: stateCodeOf(parsed.data.gstin) },
  });
  redirect("/dashboard");
}
```

**4c. A `requireBusiness()` helper** in `src/lib/session.ts`: it calls `requireUser()`, loads the business where `userId` matches, and redirects to `/onboarding` if there is none. Every invoice page and API route uses it, which also gives them the `businessId` for scoping queries.

## Step 5: Invoice upload and file storage

Goal: the owner uploads a photo or PDF from a phone or laptop; the file is stored, an `Invoice` row is created, and processing starts in the background. Time: 1 to 2 days.

**5a. A storage module with two drivers.** Create `src/lib/storage.ts` exposing just two functions, `saveFile(key, bytes, mimeType)` and `readFile(key)`. Inside, choose by an environment variable:

- `STORAGE_DRIVER=local`: write to an `uploads/` folder. Use this while developing.
- `STORAGE_DRIVER=r2`: write to a private Cloudflare R2 bucket using `@aws-sdk/client-s3` (R2 speaks the S3 protocol). Use this once deployed, because hosting servers wipe their disks on every deploy.

For R2: create a private bucket and an API token in the Cloudflare dashboard, then add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET` to `.env`. The S3 client’s endpoint is `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` with region `auto`.

The rest of the app never knows which driver is in use. That separation is a good interview talking point.

**5b. The upload API route**, `src/app/api/invoices/route.ts`. Use a route handler rather than a server action: server actions reject request bodies over 1 MB by default, and phone photos are often bigger. In order, it:

1. Calls `requireBusiness()`.
2. Reads the file from `await request.formData()`.
3. Rejects anything that isn’t `image/jpeg`, `image/png`, `image/webp` or `application/pdf`, or is over 10 MB.
4. Computes a SHA-256 hash of the bytes with Node’s `crypto` module.
5. Saves the file under the key `<businessId>/<random id>.<extension>`.
6. Creates the `Invoice` row with `status: "UPLOADED"`, the key, the file name, type and hash. If Prisma throws error code `P2002` (the unique constraint on `businessId + fileHash`), returns 409: “This file was already uploaded.”
7. Schedules processing and responds straight away:

   ```ts
   import { after } from "next/server";
   // ...after creating the invoice row:
   after(() => processInvoice(invoice.id));
   return Response.json({ id: invoice.id }, { status: 201 });
   ```

   `after()` runs the function once the response has been sent, so the owner isn’t left waiting 10 to 30 seconds for the AI. `processInvoice` is written in Step 6.

**5c. The upload page**, `src/app/(app)/upload/page.tsx`, a client component:

- A file input with `accept="image/*,application/pdf"` and `multiple`. On phones, this offers the camera directly.
- Send each file with `fetch("/api/invoices", { method: "POST", body: formData })` and show a row per file: uploading, uploaded, or the error message.
- A link to the invoice list, where statuses update (Step 8).

**Limitation to note in the README:** if the server restarts while `after()` is running, that invoice is stuck in `PROCESSING`. Project 2’s job queue exists to fix exactly this. Saying so shows he understands the trade-off.

## Step 6: AI extraction with structured output

Goal: `processInvoice(id)` sends the file to an AI model and gets back typed JSON that matches a schema. Time: 2 days.

**6a. Install the AI SDK** and one provider package. The AI SDK gives every provider the same interface, which makes project 3 easier ([structured output docs](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data), [file and image inputs](https://ai-sdk.dev/docs/foundations/prompts)):

```bash
npm install ai @ai-sdk/google   # or @ai-sdk/openai, or @ai-sdk/anthropic
```

Add the provider’s key and the chosen model to `.env`, e.g. `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) and `AI_MODEL="<a current vision-capable model id from the provider's docs>"`.

**Privacy check before real invoices:** some providers’ free tiers allow them to use submitted data to improve their products. Read the data-use terms, and use a tier that doesn’t before uploading real shops’ invoices.

**6b. The schema**, `src/lib/extraction-schema.ts`. The AI returns rupees as printed; code converts to paise later.

```ts
import { z } from "zod";

export const ExtractedInvoice = z.object({
  isInvoice: z.boolean().describe("false if this is not a GST invoice or bill"),
  supplierName: z.string().nullable(),
  supplierGstin: z.string().nullable(),
  buyerGstin: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  invoiceDate: z.string().nullable().describe("YYYY-MM-DD"),
  lines: z.array(
    z.object({
      description: z.string(),
      hsnCode: z.string().nullable(),
      quantity: z.number().nullable(),
      taxRate: z.number().describe("GST rate in percent, e.g. 18"),
      taxableValue: z.number().describe("rupees, before tax"),
      taxAmount: z.number().describe("rupees"),
    })
  ),
  taxableValue: z.number().nullable(),
  cgst: z.number().nullable(),
  sgst: z.number().nullable(),
  igst: z.number().nullable(),
  total: z.number().nullable(),
  unclearFields: z.array(z.string()).describe("names of fields that were hard to read"),
});

export type ExtractedInvoice = z.infer<typeof ExtractedInvoice>;
```

**6c. The one file that talks to AI**, `src/lib/ai.ts`. Project 3 later changes only this file:

```ts
import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import { ExtractedInvoice } from "./extraction-schema";

const PROMPT = `Extract the data printed on this Indian GST invoice.
Copy values exactly as printed. Never guess or calculate a missing value: use null.
Amounts are in rupees, as plain numbers without commas or the rupee sign.`;

export async function extractInvoice(file: Uint8Array, mediaType: string) {
  const { output, usage } = await generateText({
    model: google(process.env.AI_MODEL!),
    output: Output.object({ schema: ExtractedInvoice }),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: PROMPT },
          { type: "file", mediaType, data: file },
        ],
      },
    ],
  });
  console.log("ai usage", usage); // project 3 turns this into cost tracking
  return output;
}
```

If the reply doesn’t match the schema, the SDK throws `AI_NoObjectGeneratedError`; `processInvoice` catches it and marks the invoice `FAILED`.

**6d. `processInvoice`**, `src/lib/process-invoice.ts`:

1. **Claim the invoice atomically:** `prisma.invoice.updateMany({ where: { id, status: { in: ["UPLOADED", "FAILED"] } }, data: { status: "PROCESSING" } })`. If the count is 0, another run already has it, so stop. This makes running twice harmless, which project 2 depends on.
2. Read the file with `readFile(fileKey)` and call `extractInvoice`.
3. If `isInvoice` is false, mark `FAILED`: “This doesn’t look like an invoice.”
4. Convert rupees to paise with `Math.round(rupees * 100)` and normalize both GSTINs.
5. Work out the direction: supplier GSTIN equals the business’s GSTIN means `SALE`; buyer GSTIN equals it means `PURCHASE`; neither means a review issue.
6. Run the Step 7 checks to get a list of issues.
7. In one `prisma.$transaction`: save the fields and `aiRaw`, replace the line items, set `APPROVED` if there are no errors (and post to the ledger, Step 9) or `NEEDS_REVIEW` if there are.
8. On any error, set `FAILED` with a readable `errorMessage`. Prisma error `P2002` here means the supplier and invoice number already exist: “Looks like a duplicate of an invoice you already uploaded.”

Test it with 10 real invoices of different kinds (printed, handwritten, phone photo, PDF) before moving on. Keep these files: they become the Step 15 test set.

## Step 7: Code checks on the AI’s output

Goal: plain TypeScript verifies everything the AI extracted before it reaches the ledger. This is the strongest engineering point in the project: AI reads, code verifies. Time: 1 to 2 days.

Create `src/lib/checks.ts` with **pure functions**: data in, a list of issues out, no database or network. That makes them trivial to unit-test in Step 15. Each issue is `{ field, severity, message }`. Any `error` sends the invoice to review; a `warning` is shown but doesn’t block approval. All amounts are compared in paise, allowing ±100 paise (₹1) for rounding.

| Check | Rule | Severity |
| --- | --- | --- |
| Required fields | Invoice number, date and total are present; supplier GSTIN is present on purchases | error |
| GSTIN format | Every GSTIN present passes `isValidGstin` (Step 4) | error |
| Direction | Supplier or buyer GSTIN equals the business’s GSTIN | error |
| Unclear fields | The AI’s `unclearFields` list is empty | error (owner confirms) |
| Line sum | Sum of line taxable values equals the invoice taxable value | error |
| Grand total | Taxable value + CGST + SGST + IGST equals the total | error |
| Tax split | Same state: CGST equals SGST and IGST is 0. Different states: IGST only | error |
| Line tax | Line taxable value × rate equals line tax amount | warning |
| Tax rate | Rate is a normal slab for the invoice date | warning |
| Date | Not in the future and not more than 18 months old | warning |

**Tax rates by date.** Since 22 September 2025, the main GST slabs are 0%, 5%, 18% and 40%; the old 12% and 28% slabs were largely removed ([Vyapar summary](https://vyaparapp.in/blog/new-gst-rates/)). So 12% or 28% on a recent invoice is worth a warning, but it’s normal on older ones. A few special low rates (such as 3% and 0.25%) also exist, which is why this check only warns.

**Tax split, simplified.** If the supplier’s state code (first 2 GSTIN digits) matches the place of supply, the tax is CGST + SGST; otherwise it is IGST. For the MVP, take the place of supply as the buyer’s GSTIN state, or the business’s own state when the buyer has no GSTIN. Real place-of-supply rules have more cases, so note this simplification in the README.

Two of the checks, as a model for the rest:

```ts
export type Issue = { field: string; severity: "error" | "warning"; message: string };

const near = (a: number, b: number, tolerance = 100) => Math.abs(a - b) <= tolerance;
const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;

export function checkGrandTotal(inv: { taxableValue: number | null; cgst: number | null;
  sgst: number | null; igst: number | null; total: number | null }): Issue[] {
  if (inv.taxableValue == null || inv.total == null) return [];
  const expected = inv.taxableValue + (inv.cgst ?? 0) + (inv.sgst ?? 0) + (inv.igst ?? 0);
  return near(expected, inv.total)
    ? []
    : [{ field: "total", severity: "error",
         message: `Taxable value + tax is ${rupees(expected)}, but the total says ${rupees(inv.total)}` }];
}

export function checkTaxSplit(cgst: number, sgst: number, igst: number,
  supplierState: string, placeOfSupplyState: string): Issue[] {
  if (cgst + sgst + igst === 0) return []; // exempt or nil-rated
  if (supplierState === placeOfSupplyState) {
    return igst === 0 && near(cgst, sgst) ? []
      : [{ field: "igst", severity: "error", message: "Same-state invoice: expected equal CGST and SGST, and no IGST" }];
  }
  return cgst === 0 && sgst === 0 ? []
    : [{ field: "cgst", severity: "error", message: "Inter-state invoice: expected IGST only" }];
}
```

A `runAllChecks(data, business)` function calls every check and joins the lists. `processInvoice` saves the result in the invoice’s `issues` column, and the review screen (Step 8) highlights those fields.

## Step 8: Invoice list and review screen

Goal: the owner sees every invoice with its status, opens one that needs review, sees the file beside the extracted fields, fixes them and approves. Time: 2 days.

**8a. Two new columns** for metrics and safety. Add to `Invoice`, then `npx prisma migrate dev --name review-fields`:

```prisma
wasEdited  Boolean   @default(false)  // owner changed something the AI read
approvedAt DateTime?
```

`wasEdited` gives the headline accuracy number for the resume: the share of invoices approved with no human edits.

**8b. The list**, `src/app/(app)/invoices/page.tsx`, a server component:

- Reads filters from the URL: `?status=NEEDS_REVIEW&month=2027-01`. Keeping filters in the URL means links and the back button work.
- Queries with `prisma.invoice.findMany({ where: { businessId, ... }, orderBy: { createdAt: "desc" }, take: 50 })`. Always include `businessId`.
- Shows date, supplier, invoice number, total and a coloured status badge. A “Needs review” count sits at the top.
- While any invoice is `UPLOADED` or `PROCESSING`, a small client component calls `router.refresh()` every 3 seconds so statuses update on their own.

**8c. Serving files safely**, `src/app/api/files/[invoiceId]/route.ts`. The bucket stays private. This route calls `requireBusiness()`, loads the invoice **only if its `businessId` matches**, then streams the bytes from `readFile()` with the right `Content-Type`. Returning 404 (not 403) for other shops’ invoices avoids revealing that they exist.

**8d. The review page**, `src/app/(app)/invoices/[id]/page.tsx`:

- Left: the file (`<img>` or `<iframe>` for PDFs) loaded from the route above.
- Right: a form prefilled with the extracted values, shown in rupees. Fields with an issue get a red border (error) or amber border (warning) and the message underneath.
- Line items as an editable table.
- Buttons: **Approve**, **Retry extraction** (for `FAILED`), **Discard**.

**8e. The approve action** (a server action):

1. `requireBusiness()`, then parse the form with zod and convert rupees to paise.
2. Run `runAllChecks` again on the edited values. If errors remain, return them and don’t save.
3. In one transaction: `updateMany` where `id`, `businessId` **and** `status: "NEEDS_REVIEW"` match, setting the values, `status: "APPROVED"`, `approvedAt` and `wasEdited` (true if any value differs from `aiRaw`). If the count is 0, someone already approved it in another tab, so stop. Then post to the ledger (Step 9).

The status condition in step 3 is a small concurrency guard: two clicks or two tabs can’t approve the same invoice twice.

## Step 9: Double-entry ledger

Goal: every approved invoice becomes one balanced journal entry, written in the same transaction as the approval, and never twice. Time: 2 days.

**9a. How double entry works here.** Each entry has lines that are either a debit or a credit, and debits always equal credits. A purchase from a Mumbai supplier of ₹10,000 at 18% (CGST ₹900, SGST ₹900, total ₹11,800) becomes:

| Account | Debit (₹) | Credit (₹) |
| --- | --- | --- |
| Purchases | 10,000 |  |
| Input CGST | 900 |  |
| Input SGST | 900 |  |
| Accounts payable (owed to supplier) |  | 11,800 |

A sale is the mirror image: debit Accounts receivable with the total; credit Sales and Output CGST, SGST or IGST. When the printed total is off by up to ₹1 from rounding, a **Round-off** line takes the difference so the entry still balances.

**9b. Schema.** Add to `schema.prisma`:

```prisma
enum LedgerAccount {
  PURCHASES
  SALES
  INPUT_CGST
  INPUT_SGST
  INPUT_IGST
  OUTPUT_CGST
  OUTPUT_SGST
  OUTPUT_IGST
  ACCOUNTS_PAYABLE
  ACCOUNTS_RECEIVABLE
  ROUND_OFF
}

model JournalEntry {
  id         String       @id @default(cuid())
  businessId String
  invoiceId  String       @unique   // one entry per invoice, ever
  date       DateTime     @db.Date
  memo       String
  createdAt  DateTime     @default(now())
  lines      LedgerLine[]

  @@index([businessId, date])
}

model LedgerLine {
  id      String        @id @default(cuid())
  entryId String
  entry   JournalEntry  @relation(fields: [entryId], references: [id], onDelete: Cascade)
  account LedgerAccount
  debit   Int           @default(0)  // paise
  credit  Int           @default(0)  // paise

  @@index([entryId])
}
```

**9c. A database rule Prisma can’t express.** Create the migration without applying it, add a CHECK constraint by hand, then apply:

```bash
npx prisma migrate dev --create-only --name ledger
```

At the end of the new `migration.sql`, add:

```sql
ALTER TABLE "LedgerLine" ADD CONSTRAINT ledger_line_one_side
  CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0));
```

Then run `npx prisma migrate dev`. Now the database itself refuses a line that is negative, empty, or both debit and credit.

**9d. Posting code**, `src/lib/ledger.ts`. `postInvoice(tx, invoice)` takes the transaction client from Step 8 so the approval and the entry succeed or fail together:

1. Build the lines for a purchase or a sale as in 9a, skipping any zero amounts.
2. Add a round-off line if needed, then **assert that total debits equal total credits**, and throw if not.
3. `tx.journalEntry.create({ data: { businessId, invoiceId, date, memo, lines: { create: lines } } })`.

Because `invoiceId` is unique, a second attempt to post the same invoice fails with `P2002` instead of doubling the books. That is idempotency enforced by the database.

**Approved invoices are locked in the MVP.** Real accounting never edits or deletes posted entries; a correction is a new, reversing entry. Leave that out of scope, and say so in the README.

**Stretch goal: balance enforced by PostgreSQL.** A deferred constraint trigger checks each entry at commit time, so even buggy code can’t save an unbalanced entry:

```sql
CREATE FUNCTION check_entry_balanced() RETURNS trigger AS $$
BEGIN
  IF (SELECT COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0)
      FROM "LedgerLine" WHERE "entryId" = NEW."entryId") <> 0 THEN
    RAISE EXCEPTION 'Journal entry % is not balanced', NEW."entryId";
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_balanced
  AFTER INSERT OR UPDATE ON "LedgerLine"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_entry_balanced();
```

## Step 10: Monthly GST summary and CSV export

Goal: a dashboard that shows, for any month, sales, purchases, output tax, input tax credit and net GST, plus a CSV download for the shop’s accountant. Time: 1 to 2 days.

**10a. Dates without time zones.** Invoice dates are calendar dates, so the schema stores them with `@db.Date` (no time part). This avoids a classic bug: an invoice dated 1 February, stored as midnight in India, lands on 31 January in UTC and appears in the wrong month. Build month ranges as `start = 2027-01-01`, `end = 2027-02-01`, and filter with `date >= start AND date < end`.

**10b. The summary query**, in `src/lib/summary.ts`. Raw SQL is the clearest tool for this, and good database practice to show:

```ts
const rows = await prisma.$queryRaw<{ account: string; debit: bigint; credit: bigint }[]>`
  SELECT l.account, SUM(l.debit)::bigint AS debit, SUM(l.credit)::bigint AS credit
  FROM "LedgerLine" l
  JOIN "JournalEntry" e ON e.id = l."entryId"
  WHERE e."businessId" = ${businessId}
    AND e.date >= ${start} AND e.date < ${end}
  GROUP BY l.account`;
```

The `${...}` values become query parameters, which makes this safe from SQL injection. **Never use `$queryRawUnsafe` with user input.** Convert the `bigint` results with `Number()` before using them.

From the totals per account:

| Figure | Calculation |
| --- | --- |
| Sales (taxable) | Credits to `SALES` |
| Purchases (taxable) | Debits to `PURCHASES` |
| Output tax | Credits to `OUTPUT_CGST` + `OUTPUT_SGST` + `OUTPUT_IGST` |
| Input tax credit | Debits to `INPUT_CGST` + `INPUT_SGST` + `INPUT_IGST` |
| Net GST (simplified) | Output tax − input tax credit; positive is payable, negative carries forward |

Label the page clearly: “Estimate for bookkeeping. Real GST set-off rules have more steps; confirm with your accountant before filing.”

**10c. The dashboard**, `src/app/(app)/dashboard/page.tsx`: a month picker (in the URL, `?month=2027-01`), five figure cards, the count of invoices needing review, and the top 5 suppliers by purchase value (a `groupBy` on `supplierGstin`).

**10d. CSV export**, `src/app/api/export/route.ts?month=2027-01`. One row per approved invoice: date, invoice number, supplier, supplier GSTIN, direction, taxable value, CGST, SGST, IGST, total. Three details make it work in Excel:

- Wrap every value in double quotes and double any quotes inside (`"Sharma ""&"" Sons"`), so commas in names don’t break columns.
- Start the file with a UTF-8 byte-order mark (`\uFEFF`) so Excel shows ₹ and Hindi or Marathi names correctly.
- Send `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment; filename="gst-2027-01.csv"`.

**10e. Measure the query (resume material).** Write `prisma/seed.ts` to insert about 50,000 fake approved invoices with ledger entries for one test business. Run the summary query inside `EXPLAIN ANALYZE` with and without the `(businessId, date)` index, and record both times. “Monthly summary in X ms over 50k invoices; Y× faster with a composite index” is a concrete, provable bullet.

## Testing and CI with GitHub Actions

Goal: tests for every rule that touches money, run automatically on every push and pull request, plus a separate script that measures AI accuracy. Time: 1 to 2 days, then a little with each step.

**Unit tests with Vitest**

```bash
npm install -D vitest tsx
```

Create `vitest.config.ts` so the `@/` imports work in tests:

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
});
```

In `package.json` scripts, add `"test": "vitest run"` and `"typecheck": "tsc --noEmit"`. A first test file, `src/lib/checks.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { isValidGstin } from "@/lib/gstin";
import { checkTaxSplit } from "@/lib/checks";

describe("GSTIN", () => {
  it("accepts a valid GSTIN", () => expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true));
  it("rejects a wrong check character", () => expect(isValidGstin("27AAPFU0939F1ZW")).toBe(false));
  it("ignores spaces and lower case", () => expect(isValidGstin(" 27aapfu0939f1zv ")).toBe(true));
});

describe("tax split", () => {
  it("accepts equal CGST and SGST in the same state", () =>
    expect(checkTaxSplit(90000, 90000, 0, "27", "27")).toEqual([]));
  it("flags IGST on a same-state invoice", () =>
    expect(checkTaxSplit(0, 0, 180000, "27", "27")).toHaveLength(1));
});
```

**What must be tested:**

- [ ] GSTIN: valid, wrong check character, wrong length, spaces and lower case
- [ ] Each Step 7 check: one passing and one failing case, plus the ₹1 rounding edge
- [ ] Ledger lines: purchase, sale, intra-state, inter-state and round-off entries all balance; zero amounts are skipped
- [ ] Rupees to paise: `1180.5` becomes `118050`, never `118049`

**The CI workflow**, `.github/workflows/ci.yml`. The env values are placeholders that let the build run; no real secrets are needed:

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    env:
      DATABASE_URL: postgresql://gst:gst@localhost:5432/gst
      BETTER_AUTH_SECRET: ci-placeholder-secret-at-least-32-chars
      BETTER_AUTH_URL: http://localhost:3000
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npx prisma generate
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
```

Then, in GitHub, Settings → Branches: add a rule for `main` that requires the `check` job to pass before merging. Now broken code can’t reach `main`.

**AI accuracy script (run by hand, not in CI).** Put 20 to 30 real invoices in `eval/` (from Step 6, with the owners’ permission, and kept out of the public repo), each with an `expected.json` holding the correct values. `scripts/eval-extraction.ts` runs `extractInvoice` on each and prints per-field accuracy (“invoice number 96%, total 100%, GSTIN 93%”). Run it with `npx tsx scripts/eval-extraction.ts` after every prompt or model change. It stays out of CI because it costs money and needs a real API key.

## Deployment

Goal: the app live at a public HTTPS address, redeploying automatically when `main` changes. Deploy early (end of week 1) with whatever works, then keep it live. Time: half a day the first time.

**Where to host.** Pick a platform that runs a **long-lived Node.js server** and offers managed PostgreSQL, such as Render or Railway. A long-lived server suits `after()` today and the project 2 queue workers later. Serverless hosts also run Next.js, but background work is limited to short request lifetimes there. Check each platform’s current pricing; free plans often sleep when idle, which makes the first visit slow.

**Steps**

1. Create a managed PostgreSQL database and copy its connection string (it usually needs `?sslmode=require` at the end).
2. Create a production R2 bucket and token, separate from any test bucket.
3. Create a web service from the GitHub repo:
   - Build command: `npm ci && npx prisma generate && npm run build`
   - Pre-deploy command (or the start of the start command if there is no pre-deploy option): `npx prisma migrate deploy`
   - Start command: `npm start`

   Use `migrate deploy` in production, never `migrate dev`: it applies existing migrations and never creates or resets anything.
4. Set every variable from `.env.example` with production values: `DATABASE_URL`, a **new** `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (the public address), `STORAGE_DRIVER=r2` with the R2 values, the AI key and `AI_MODEL`.
5. Turn on auto-deploy from `main`. With the branch rule from the CI section, only tested code gets deployed.
6. Smoke test on the live site: sign up, add the business, upload an invoice, approve it, check the summary and the CSV.

**Before real shops use it:** confirm the database plan includes automatic backups, set the AI provider’s spending limit, and check the error logs in the host’s dashboard once a day.

## Real users, privacy and metrics

Two or three shops using the app every week is what turns this from a student project into a product. Start looking as soon as the MVP is live (Step 8 done).

**Finding the first shops**

- Start with people who already trust Mann: family businesses, the local kirana, medical or hardware store.
- Best channel: a **chartered accountant**. One CA handles dozens of small clients and feels the pain of messy invoices every month.
- Offer it free. Sit with each owner the first time they use it, and watch without helping. Every point where they hesitate is a bug or a design fix.
- Keep a `FEEDBACK.md` in the repo: date, shop, what they asked for, what was built. Interviewers love “a shop owner asked for X, so I built Y.”

**Privacy rules (non-negotiable)**

- Get each owner’s agreement in writing (a WhatsApp message is fine) covering what is stored, who can see it, and that they can ask for deletion at any time.
- Invoices contain names, phone numbers and addresses, which is personal data under India’s Digital Personal Data Protection Act, 2023. Treat all of it as confidential.
- Keep the bucket private, serve files only through the ownership-checked route (Step 8c), and never log invoice contents.
- Build a “Delete my account and data” button that removes the business, invoices, ledger entries and stored files.
- Use invented sample invoices in the README, screenshots and demo video, never real shops’ data.

**Metrics to collect** (these become resume bullets). Add a `processedAt DateTime?` column set by `processInvoice` to measure processing time.

| Metric | How to get it |
| --- | --- |
| Invoices processed | Count of `APPROVED` invoices |
| Value processed (₹) | Sum of `total` on approved invoices |
| Active shops | Businesses with an upload in the last 14 days |
| Auto-approval rate | Approved with `wasEdited = false` ÷ all approved |
| Field accuracy | The eval script from the testing section |
| Processing time | Median of `processedAt − createdAt` |
| AI cost per invoice | Logged `usage` tokens × the provider’s price |
| Summary query time | `EXPLAIN ANALYZE` results from Step 10e |

Write the numbers down weekly in the README’s “Results” section, with the date, so the growth is visible.

## Finishing: README, demo video, resume bullets and schedule

A recruiter spends about a minute on the repo. The README and a 2-minute video decide whether they look further.

**README sections, in this order**

1. Name, one-line description, **live link** and **demo video link**
2. One screenshot of the review screen with an error caught
3. The problem (2 sentences on why small shops struggle with invoices)
4. Features (the 6 MVP points)
5. Architecture diagram and tech stack
6. Design decisions: paise integers, “AI reads, code verifies”, idempotent processing and posting, the `after()` trade-off
7. Results: the metrics table, dated
8. Run it locally: `docker compose up -d`, copy `.env.example` to `.env`, `npx prisma migrate dev`, `npm run dev`
9. Tests and CI
10. Limitations and what’s next (job queue, LLM gateway)

**Demo video (2 minutes, sample invoices only)**

| Time | Show |
| --- | --- |
| 0:00–0:15 | The problem, in one sentence |
| 0:15–0:45 | Upload an invoice from a phone |
| 0:45–1:15 | The review screen catching a wrong total, fixed and approved |
| 1:15–1:35 | Monthly summary and CSV download |
| 1:35–2:00 | The architecture diagram and one engineering decision |

Record the screen, upload it to YouTube as unlisted, and link it at the top of the README.

**Resume bullet patterns.** Fill in only real, measured numbers:

- *Built and deployed GST Assistant (Next.js, TypeScript, PostgreSQL, Prisma), used by \[N\] Mumbai shops to process \[X\] invoices worth ₹\[Y\].*
- *Extracted invoice data with a vision LLM and schema-validated output; \[Z\]% auto-approved after 10 rule-based checks (GSTIN checksum, tax split, totals).*
- *Designed a double-entry ledger with database-enforced constraints and idempotent posting; monthly GST summary in \[T\] ms over 50k invoices.*

**Schedule.** The MVP is live by 7 January, and the week after goes to shops, accuracy and presentation. Projects 2 and 3 start after 14 January.

```mermaid
gantt
  title Project 1 schedule
  dateFormat YYYY-MM-DD
  axisFormat %b %d
  Setup and Step 1        :2026-12-18, 2d
  Step 2 database         :2026-12-20, 2d
  Step 3 auth             :2026-12-22, 2d
  Step 4 business         :2026-12-24, 1d
  Step 5 upload, deploy   :2026-12-25, 2d
  Step 6 AI extraction    :2026-12-27, 3d
  Step 7 checks, tests    :2026-12-30, 2d
  Step 8 review screen    :2027-01-01, 2d
  Step 9 ledger           :2027-01-03, 2d
  Step 10 summary, CSV    :2027-01-05, 2d
  MVP live, first shop    :milestone, 2027-01-07, 0d
  Shops, README, video    :2027-01-08, 7d
```

If a step runs over, cut scope from Step 10 (top suppliers, CSV polish) rather than moving the 7 January launch: a live MVP with real users matters more than extra features.

## Troubleshooting

Most problems on this stack come from a handful of causes. Read the whole error message first; the cause is usually named in it.

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `Cannot find module '@/generated/prisma/client'` | Prisma client not generated | Run `npx prisma generate` after every schema change |
| `P1001: Can't reach database server` | Docker isn’t running, or another PostgreSQL uses port 5432 | `docker compose up -d`; stop the other PostgreSQL or change the port |
| Prisma 8 got installed | `prisma` without a version now resolves to the 8 release candidate | Reinstall all three as `@7`: `prisma`, `@prisma/client`, `@prisma/adapter-pg` |
| `prismaAdapter` import fails | Import path differs between Better Auth versions | Check the current [Better Auth Prisma docs](https://better-auth.com/docs/adapters/prisma) and match their import |
| “Too many connections” in development | A new `PrismaClient` is created per file | Import `prisma` only from `src/lib/db.ts` |
| Sign-in works locally but not when deployed | `BETTER_AUTH_URL` still says localhost | Set it to the public HTTPS address and redeploy |
| `AI_NoObjectGeneratedError` | The model’s reply didn’t match the schema | Retry once; check the photo is sharp; try a stronger model |
| 401 or 403 from the AI provider | Wrong key, wrong variable name, or spending limit reached | Check the variable name the provider package expects and the dashboard limit |
| Upload fails for big photos | Upload sent through a server action (1 MB limit) | Use the `/api/invoices` route handler from Step 5 |
| Invoices stuck in `PROCESSING` | The server restarted during `after()` | Add a “Retry” that resets ones older than 10 minutes; project 2 fixes this properly |
| An invoice appears in the wrong month | Dates stored with a time and time zone | Use `@db.Date` columns (Steps 2 and 9) |
| “Hydration failed” error in the browser | Server and browser rendered different HTML (e.g. `new Date()` or `Math.random()` during render) | Move that code into a client component’s effect, or pass the value from the server |
| CI fails but local works | Migration or file not committed, or a missing env variable in the workflow | `git status` for uncommitted files; add the variable to the workflow’s `env` |

**When stuck for more than 30 minutes:** write down what was expected, what happened, and the exact error. Then search the error, check the library’s docs for the installed version, or ask an AI assistant with the error and the relevant file. Writing it down often reveals the answer before asking.
