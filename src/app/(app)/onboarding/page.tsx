import { redirect } from "next/navigation";
import { BusinessForm } from "@/components/business-form";
import { Card } from "@/components/ui";
import { getCurrentBusiness, requireUser } from "@/lib/session";

export default async function OnboardingPage() {
  await requireUser();
  if (await getCurrentBusiness()) redirect("/dashboard");
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-1 text-2xl font-semibold">Add your business</h1>
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        Your GSTIN tells us which invoices are your purchases and which are your sales, and whether tax should be
        CGST + SGST or IGST.
      </p>
      <Card>
        <BusinessForm initial={{ name: "", gstin: "", address: "" }} submitLabel="Save and continue" />
      </Card>
    </div>
  );
}
