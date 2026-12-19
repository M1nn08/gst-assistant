import { execFileSync } from "node:child_process";

/**
 * Integration tests run against a separate PostgreSQL database named in
 * TEST_DATABASE_URL (never the development or production database). When it
 * is set, migrations are applied once before the run, and DATABASE_URL is
 * pointed at it for the test process. When it is not set, tests that need a
 * database are skipped (see tests/db.ts).
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    console.warn("TEST_DATABASE_URL not set: database integration tests will be skipped");
    return;
  }
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
}
