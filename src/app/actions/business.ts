"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { stateCodeOf } from "@/lib/gstin";
import { BusinessInput, type BusinessFormState } from "@/lib/business-input";

function readForm(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    gstin: String(formData.get("gstin") ?? ""),
    address: String(formData.get("address") ?? ""),
  };
}

function fieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const errors: NonNullable<BusinessFormState["errors"]> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as "name" | "gstin" | "address";
    errors[key] ??= issue.message;
  }
  return errors;
}

function isUniqueViolation(error: unknown, field: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002" &&
    JSON.stringify(error.meta ?? {}).includes(field)
  );
}

/**
 * Creates or updates the signed-in user's business. The business is always
 * looked up by the session's user id, never by an id sent from the browser,
 * so one user can never touch another user's business.
 */
export async function saveBusiness(_prev: BusinessFormState, formData: FormData): Promise<BusinessFormState> {
  const user = await requireUser();
  const values = readForm(formData);
  const parsed = BusinessInput.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const { name, gstin, address } = parsed.data;
  const existing = await prisma.business.findUnique({ where: { userId: user.id } });

  try {
    if (!existing) {
      await prisma.business.create({
        data: { userId: user.id, name, gstin, address, stateCode: stateCodeOf(gstin) },
      });
    } else {
      if (existing.gstin !== gstin) {
        // Changing the GSTIN would silently change how already-approved
        // invoices were classified (purchase vs sale, CGST/SGST vs IGST).
        const approved = await prisma.invoice.count({ where: { businessId: existing.id, status: "APPROVED" } });
        if (approved > 0) {
          return {
            errors: { gstin: "The GSTIN can't be changed after invoices have been approved into the books" },
            values,
          };
        }
      }
      await prisma.business.update({
        where: { userId: user.id },
        data: { name, gstin, address, stateCode: stateCodeOf(gstin) },
      });
    }
  } catch (error) {
    if (isUniqueViolation(error, "gstin")) {
      return { errors: { gstin: "This GSTIN is already registered by another account" }, values };
    }
    throw error;
  }

  revalidatePath("/", "layout");
  if (!existing) redirect("/dashboard");
  return { saved: true, values: { name, gstin, address: address ?? "" } };
}
