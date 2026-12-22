import { describe, expect, it } from "vitest";
import { extractInvoice, ExtractionError } from "@/lib/ai";

describe("extractInvoice configuration", () => {
  it("fails with a readable, non-retryable error when no API key is configured", async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    try {
      const promise = extractInvoice(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), "application/pdf");
      await expect(promise).rejects.toBeInstanceOf(ExtractionError);
      await expect(promise).rejects.toMatchObject({ retryable: false });
    } finally {
      if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
    }
  });
});
