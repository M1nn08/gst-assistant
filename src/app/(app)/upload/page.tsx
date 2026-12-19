import { requireBusiness } from "@/lib/session";
import { UploadForm } from "./upload-form";

export default async function UploadPage() {
  await requireBusiness();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-2xl font-semibold">Upload invoices</h1>
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        Purchase bills from suppliers and sales invoices you issued. Each file is read automatically after upload.
      </p>
      <UploadForm />
    </div>
  );
}
