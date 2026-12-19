"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Button, Card, cx } from "@/components/ui";

type Row = { key: string; name: string; state: "uploading" | "done" | "error"; message?: string; invoiceId?: string };

const MAX_BYTES = 10 * 1024 * 1024;

export function UploadForm() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);

  const update = (key: string, patch: Partial<Row>) =>
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function uploadFiles(files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    const batch = files.map((file, i) => ({ file, key: `${Date.now()}-${i}-${file.name}` }));
    setRows((current) => [...batch.map(({ file, key }) => ({ key, name: file.name, state: "uploading" as const })), ...current]);

    // One at a time keeps memory and server load low on phones.
    for (const { file, key } of batch) {
      if (file.size > MAX_BYTES) {
        update(key, { state: "error", message: "Larger than 10 MB" });
        continue;
      }
      const body = new FormData();
      body.append("file", file);
      try {
        const res = await fetch("/api/invoices", { method: "POST", body });
        const data = (await res.json().catch(() => ({}))) as { id?: string; invoiceId?: string; error?: string };
        if (res.ok) update(key, { state: "done", invoiceId: data.id });
        else update(key, { state: "error", message: data.error ?? `Upload failed (${res.status})`, invoiceId: data.invoiceId });
      } catch {
        update(key, { state: "error", message: "Network error. Check your connection and try again." });
      }
    }
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <label
          htmlFor="file"
          className="flex cursor-pointer flex-col items-center gap-2 rounded-md border-2 border-dashed border-zinc-300 px-4 py-10 text-center hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void uploadFiles(Array.from(e.dataTransfer.files));
          }}
        >
          <span className="font-medium">Choose invoice photos or PDFs</span>
          <span className="text-sm text-zinc-500">JPEG, PNG, WebP or PDF, up to 10 MB each. On a phone you can take a photo.</span>
          <input
            ref={inputRef}
            id="file"
            name="file"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            disabled={busy}
            onChange={(e) => void uploadFiles(Array.from(e.target.files ?? []))}
          />
        </label>
        <div className="mt-3 flex justify-end">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? "Uploading…" : "Select files"}
          </Button>
        </div>
      </Card>

      {rows.length > 0 && (
        <Card>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800" aria-live="polite">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate">{row.name}</span>
                <span
                  className={cx(
                    "shrink-0",
                    row.state === "uploading" && "text-zinc-500",
                    row.state === "done" && "text-emerald-700 dark:text-emerald-400",
                    row.state === "error" && "text-red-700 dark:text-red-400",
                  )}
                >
                  {row.state === "uploading" && "Uploading…"}
                  {row.state === "done" && (
                    <Link href={`/invoices/${row.invoiceId}`} className="underline">
                      Uploaded
                    </Link>
                  )}
                  {row.state === "error" &&
                    (row.invoiceId ? (
                      <Link href={`/invoices/${row.invoiceId}`} className="underline">
                        {row.message}
                      </Link>
                    ) : (
                      row.message
                    ))}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 text-right text-sm">
            <Link href="/invoices" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              Go to invoices →
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
