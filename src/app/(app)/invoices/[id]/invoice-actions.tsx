"use client";

import { useState, useTransition } from "react";
import { discard, retryExtraction } from "@/app/actions/invoices";
import { Alert, Button } from "@/components/ui";

/** Buttons for invoices that failed or are stuck: read again, or discard. */
export function FailedInvoiceActions({ invoiceId, canRetry }: { invoiceId: string; canRetry: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {message && <Alert kind={message.kind}>{message.text}</Alert>}
      <div className="flex flex-wrap gap-2">
        {canRetry && (
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await retryExtraction(invoiceId);
                setMessage(r.error ? { kind: "error", text: r.error } : { kind: "info", text: r.message ?? "Retrying…" });
              })
            }
          >
            Read again
          </Button>
        )}
        {confirm ? (
          <Button type="button" variant="danger" disabled={pending} onClick={() => startTransition(async () => {
            const r = await discard(invoiceId);
            if (r?.error) setMessage({ kind: "error", text: r.error });
          })}>
            Yes, discard
          </Button>
        ) : (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirm(true)}>
            Discard invoice
          </Button>
        )}
      </div>
    </div>
  );
}
