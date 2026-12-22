import { z } from "zod";
import { GSTIN_PROBLEM_MESSAGES, gstinProblem, normalizeGstin } from "@/lib/gstin";

export const BusinessInput = z.object({
  name: z.string().trim().min(2, "Enter the business name").max(120, "Keep the name under 120 characters"),
  gstin: z
    .string()
    .transform(normalizeGstin)
    .superRefine((value, ctx) => {
      const problem = gstinProblem(value);
      if (problem) ctx.addIssue({ code: "custom", message: GSTIN_PROBLEM_MESSAGES[problem] });
    }),
  address: z
    .string()
    .trim()
    .max(500, "Keep the address under 500 characters")
    .transform((v) => (v === "" ? null : v)),
});

export type BusinessFormState = {
  errors?: Partial<Record<"name" | "gstin" | "address" | "form", string>>;
  saved?: boolean;
  values?: { name: string; gstin: string; address: string };
};
