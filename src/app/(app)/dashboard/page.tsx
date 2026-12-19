import { requireBusiness } from "@/lib/session";

export default async function DashboardPage() {
  const { business } = await requireBusiness();
  return (
    <div>
      <h1 className="text-2xl font-semibold">{business.name}</h1>
    </div>
  );
}
