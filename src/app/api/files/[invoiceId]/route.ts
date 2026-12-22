import { prisma } from "@/lib/db";
import { requireBusinessForApi } from "@/lib/session";
import { readFile } from "@/lib/storage";

// Serves an invoice's stored file to its owner only. The bucket stays private;
// this route is the only way to read a file. Another business's invoice
// answers 404, not 403, so its existence is not revealed.
export async function GET(_request: Request, ctx: RouteContext<"/api/files/[invoiceId]">) {
  const auth = await requireBusinessForApi();
  if ("error" in auth) return auth.error;
  const { invoiceId } = await ctx.params;

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, businessId: auth.business.id },
    select: { fileKey: true, fileName: true, mimeType: true },
  });
  if (!invoice) return Response.json({ error: "Not found" }, { status: 404 });

  let bytes: Uint8Array;
  try {
    bytes = await readFile(invoice.fileKey);
  } catch {
    return Response.json({ error: "The stored file could not be read" }, { status: 500 });
  }

  const headers = new Headers({
    "Content-Type": invoice.mimeType,
    "Content-Length": String(bytes.byteLength),
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(invoice.fileName)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (invoice.mimeType.startsWith("image/")) {
    headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  }
  return new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]), { headers });
}
