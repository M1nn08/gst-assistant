import { BusinessForm } from "@/components/business-form";
import { Card } from "@/components/ui";
import { stateName } from "@/lib/gstin";
import { requireBusiness } from "@/lib/session";

export default async function BusinessPage() {
  const { business } = await requireBusiness();
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-1 text-2xl font-semibold">Business profile</h1>
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        State from GSTIN: {stateName(business.stateCode)} ({business.stateCode}). GSTIN format checked; registration
        status is not verified with the GST portal.
      </p>
      <Card>
        <BusinessForm
          initial={{ name: business.name, gstin: business.gstin, address: business.address ?? "" }}
          submitLabel="Save changes"
        />
      </Card>
    </div>
  );
}
