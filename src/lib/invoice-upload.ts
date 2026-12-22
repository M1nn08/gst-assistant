import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { deleteFile, saveFile } from "@/lib/storage";
import { checkUpload, cleanFileName } from "@/lib/upload-validation";

export type UploadResult =
  | { ok: true; invoiceId: string }
  | { ok: false; status: number; error: string; existingInvoiceId?: string };

/**
 * Stores one uploaded invoice file and creates its Invoice row.
 *
 * Order matters for consistency: the file is saved first and the row created
 * second; if creating the row fails, the file is deleted again, so there is
 * never a row without a file. A leftover file without a row (if the delete
 * itself fails) is harmless and unreachable, because files are only served
 * through their Invoice row.
 */
export async function storeInvoiceUpload(businessId: string, file: File): Promise<UploadResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkUpload(bytes);
  if (!check.ok) return check;

  const fileHash = createHash("sha256").update(bytes).digest("hex");
  const duplicate = await prisma.invoice.findUnique({
    where: { businessId_fileHash: { businessId, fileHash } },
    select: { id: true },
  });
  if (duplicate) {
    return { ok: false, status: 409, error: "This file was already uploaded", existingInvoiceId: duplicate.id };
  }

  const fileKey = `${businessId}/${randomBytes(18).toString("base64url")}.${check.type.extension}`;
  await saveFile(fileKey, bytes, check.type.mimeType);

  try {
    const invoice = await prisma.invoice.create({
      data: {
        businessId,
        fileKey,
        fileName: cleanFileName(file.name),
        mimeType: check.type.mimeType,
        fileSize: bytes.byteLength,
        fileHash,
      },
      select: { id: true },
    });
    return { ok: true, invoiceId: invoice.id };
  } catch (error) {
    await deleteFile(fileKey).catch(() => {});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // Same file uploaded twice at the same moment.
      return { ok: false, status: 409, error: "This file was already uploaded" };
    }
    throw error;
  }
}
