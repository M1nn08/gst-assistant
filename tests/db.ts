import { describe } from "vitest";

export const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);

if (hasTestDatabase) {
  // Must happen before src/lib/db.ts is imported by a test.
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

/** describe() that only runs when a test database is configured. */
export const describeDb = hasTestDatabase ? describe : describe.skip;
