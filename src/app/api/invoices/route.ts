import { after } from "next/server";
import { processInvoice } from "@/lib/process-invoice";
import { requireBusinessForApi } from "@/lib/session";
import { storeInvoiceUpload } from "@/lib/invoice-upload";
import { MAX_UPLOAD_BYTES } from "@/lib/upload-validation";

// Upload one invoice file (multipart/form-data, field "file").
// A route handler rather than a server action: server actions reject request
// bodies over 1 MB by default, and phone photos are often larger.
export async function POST(request: Request) {
  const ctx = await requireBusinessForApi();
  if ("error" in ctx) return ctx.error;

  // Reject obviously oversized bodies before reading them.
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) {
    return Response.json({ error: "The file is larger than 10 MB" }, { status: 413 });
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return Response.json({ error: "Send the file as multipart/form-data" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "No file was sent" }, { status: 400 });
  }

  try {
    const result = await storeInvoiceUpload(ctx.business.id, file);
    if (!result.ok) {
      return Response.json({ error: result.error, invoiceId: result.existingInvoiceId }, { status: result.status });
    }
    // Read the invoice with AI after the response is sent, so the upload
    // returns at once. If the server restarts mid-way, the invoice stays in
    // PROCESSING and can be retried from the invoice page after 10 minutes.
    after(() => processInvoice(result.invoiceId));
    return Response.json({ id: result.invoiceId }, { status: 201 });
  } catch (error) {
    console.error("upload failed", { businessId: ctx.business.id, error: error instanceof Error ? error.message : "unknown" });
    return Response.json({ error: "The upload could not be saved. Try again." }, { status: 500 });
  }
}
