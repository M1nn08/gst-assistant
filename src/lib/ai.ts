import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import sharp from "sharp";
import { ExtractedInvoice } from "@/lib/extraction-schema";

/**
 * The only file that talks to the AI provider (Anthropic's Claude API).
 * Configuration:
 *   ANTHROPIC_API_KEY  required
 *   AI_MODEL           optional, defaults to claude-opus-5-5
 */

const DEFAULT_MODEL = "claude-opus-5-5";

const SYSTEM_PROMPT = `You read Indian GST invoices for a small-business bookkeeping app.
Copy what is printed. Do not guess, infer or calculate any value: if a field is not printed or you cannot read it with confidence, use null.
Amounts are rupees as printed, as plain numbers (no commas, no ₹). Use the totals printed on the document, not your own sums.
Dates on Indian invoices are day first (DD/MM/YYYY or DD-MM-YY); return them as YYYY-MM-DD.
List in uncertainFields every field you filled in but could not read clearly (blurred, cut off, handwritten, overwritten).
If the document is not an invoice, bill, credit note or debit note, set isInvoice to false and leave the other fields null or empty.`;

/** A failure with a message that is safe to show to the shop owner. */
export class ExtractionError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

export type ExtractionResult = { data: ExtractedInvoice; model: string };
export type ExtractInvoice = (file: Uint8Array, mimeType: string) => Promise<ExtractionResult>;

let client: Anthropic | undefined;
function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ExtractionError("AI extraction is not configured on this server (ANTHROPIC_API_KEY is missing).", false);
  }
  // The SDK retries rate limits, overloads and connection errors twice with backoff.
  client ??= new Anthropic({ timeout: 120_000, maxRetries: 2 });
  return client;
}

/** Large phone photos are shrunk so the long side is at most 2000 px: enough to read, and within API limits. */
async function prepareImage(file: Uint8Array): Promise<{ data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }> {
  const resized = await sharp(file).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return { data: resized.toString("base64"), mediaType: "image/jpeg" };
}

async function documentBlock(file: Uint8Array, mimeType: string): Promise<Anthropic.Beta.BetaContentBlockParam> {
  if (mimeType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(file).toString("base64") } };
  }
  if (mimeType === "image/jpeg" || mimeType === "image/png" || mimeType === "image/webp") {
    const image = await prepareImage(file);
    return { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } };
  }
  throw new ExtractionError("This file type can't be read.", false);
}

export const extractInvoice: ExtractInvoice = async (file, mimeType) => {
  const anthropic = getClient();
  const model = process.env.AI_MODEL || DEFAULT_MODEL;
  const block = await documentBlock(file, mimeType);

  let response;
  try {
    response = await anthropic.beta.messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      // Reading a document carefully needs some reasoning, but not the most.
      output_config: { effort: "medium", format: betaZodOutputFormat(ExtractedInvoice) },
      // If the model declines (rare false positives on documents), the API
      // re-runs the request on a fallback model chosen by refusal category.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: [block, { type: "text", text: "Extract this document into the required JSON format." }],
        },
      ],
    });
  } catch (error) {
    throw toExtractionError(error);
  }

  if (response.stop_reason === "refusal") {
    throw new ExtractionError("The AI declined to read this document. Enter the details by hand.", false);
  }
  if (response.stop_reason === "max_tokens") {
    throw new ExtractionError("The invoice was too long to read in one pass. Enter the details by hand.", false);
  }
  if (!response.parsed_output) {
    throw new ExtractionError("The AI's answer didn't match the invoice format. Try again.", true);
  }
  console.info("ai extraction usage", {
    model: response.model,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  });
  return { data: response.parsed_output, model: response.model };
};

function toExtractionError(error: unknown): ExtractionError {
  if (error instanceof ExtractionError) return error;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new ExtractionError("The AI service rejected this server's credentials. Check ANTHROPIC_API_KEY.", false);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new ExtractionError("The AI service is busy right now. Retry in a minute.", true);
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new ExtractionError("The AI service took too long to answer. Retry.", true);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new ExtractionError("Couldn't reach the AI service. Retry.", true);
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new ExtractionError("The AI service couldn't process this file (it may be too large or damaged).", false);
  }
  if (error instanceof Anthropic.APIError) {
    return new ExtractionError(`The AI service returned an error (${error.status ?? "unknown"}). Retry later.`, true);
  }
  return new ExtractionError("Something went wrong while reading the invoice. Retry.", true);
}
