import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Each test run stores files in its own temporary folder.
process.env.STORAGE_DRIVER = "local";
process.env.LOCAL_UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "gst-uploads-"));

/** A valid GSTIN with a random PAN part, so tests never collide on unique GSTINs. */
export function randomGstin(stateCode = "27"): string {
  const C = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const letters = (n: number) => Array.from(randomBytes(n), (b) => String.fromCharCode(65 + (b % 26))).join("");
  const digits = String(1000 + (randomBytes(2).readUInt16BE() % 9000));
  const first14 = `${stateCode}${letters(5)}${digits}${letters(1)}1Z`;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = C.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return first14 + C[(36 - (sum % 36)) % 36];
}

/** Creates a user and business directly in the test database. */
export async function createBusiness(prisma: import("@/generated/prisma/client").PrismaClient, gstin = randomGstin()) {
  const id = randomBytes(12).toString("hex");
  const user = await prisma.user.create({ data: { id, name: "Test", email: `${id}@example.com` } });
  return prisma.business.create({ data: { userId: user.id, name: "Test Shop", gstin, stateCode: gstin.slice(0, 2) } });
}

/** Minimal valid PDF bytes with unique content. */
export function fakePdf(tag = randomBytes(8).toString("hex")) {
  return new TextEncoder().encode(`%PDF-1.4\n% test ${tag}\n`);
}
