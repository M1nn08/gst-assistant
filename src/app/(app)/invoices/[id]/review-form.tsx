"use client";

import { useMemo, useState, useTransition } from "react";
import { discard, submitReview, type ReviewActionState } from "@/app/actions/invoices";
import type { Issue } from "@/lib/checks";
import type { ReviewPayload } from "@/lib/review-input";
import { Alert, Button, cx } from "@/components/ui";

type LinePayload = ReviewPayload["lines"][number];

const STATES: [string, string][] = [
  ["", "Not printed"], ["01", "Jammu and Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"],
  ["05", "Uttarakhand"], ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"], ["09", "Uttar Pradesh"], ["10", "Bihar"],
  ["11", "Sikkim"], ["12", "Arunachal Pradesh"], ["13", "Nagaland"], ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"],
  ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"], ["21", "Odisha"], ["22", "Chhattisgarh"],
  ["23", "Madhya Pradesh"], ["24", "Gujarat"], ["26", "Dadra and Nagar Haveli and Daman and Diu"], ["27", "Maharashtra"],
  ["29", "Karnataka"], ["30", "Goa"], ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"],
  ["35", "Andaman and Nicobar Islands"], ["36", "Telangana"], ["37", "Andhra Pradesh"], ["38", "Ladakh"], ["97", "Other Territory"],
];

/** AI field names like "lines[2].taxAmount" → form keys like "lines.2.taxAmount". */
const normalizeKey = (k: string) => k.replace(/\[(\d+)\]/g, ".$1");

const emptyLine: LinePayload = { description: "", hsnCode: "", quantity: "", unit: "", unitPrice: "", taxRate: "", taxableValue: "", taxAmount: "" };

export function ReviewForm({
  invoiceId,
  initial,
  initialIssues,
  uncertainFields,
  readOnly,
}: {
  invoiceId: string;
  initial: ReviewPayload;
  initialIssues: Issue[];
  uncertainFields: string[];
  readOnly: boolean;
}) {
  const [form, setForm] = useState<ReviewPayload>(initial);
  const [state, setState] = useState<ReviewActionState>({ issues: initialIssues });
  const [pending, startTransition] = useTransition();
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const issues = state.issues ?? [];
  const uncertain = useMemo(() => new Set(uncertainFields.map(normalizeKey)), [uncertainFields]);
  const issueFor = (key: string) => issues.filter((i) => i.field === key);
  const errorFor = (key: string) => state.fieldErrors?.[key];

  const set = <K extends keyof ReviewPayload>(key: K, value: ReviewPayload[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setLine = (i: number, key: keyof LinePayload, value: string) =>
    setForm((f) => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, [key]: value } : l)) }));

  function run(approve: boolean) {
    startTransition(async () => {
      const result = await submitReview(invoiceId, JSON.stringify(form), approve);
      setState((prev) => ({ ...result, issues: result.issues ?? prev.issues }));
      if (result.ok && approve) window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  function onDiscard() {
    startTransition(async () => {
      const result = await discard(invoiceId);
      if (result?.error) setState((prev) => ({ ...prev, error: result.error }));
    });
  }

  const fieldClass = (key: string) => {
    const severity = errorFor(key) || issueFor(key).some((i) => i.severity === "error") ? "error" : issueFor(key).length ? "warning" : null;
    return cx(
      "w-full rounded-md border bg-white px-2 py-1.5 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-zinc-50 disabled:text-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:disabled:bg-zinc-950 dark:disabled:text-zinc-300",
      severity === "error" ? "border-red-600" : severity === "warning" ? "border-amber-500" : "border-zinc-300 dark:border-zinc-700",
      uncertain.has(key) && "bg-amber-50 dark:bg-amber-950",
    );
  };

  const messages = (k: string) => (
    <>
      {errorFor(k) && <p className="text-xs text-red-700 dark:text-red-400">{errorFor(k)}</p>}
      {issueFor(k).map((i, n) => (
        <p key={n} className={cx("text-xs", i.severity === "error" ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400")}>
          {i.message}
        </p>
      ))}
      {uncertain.has(k) && <p className="text-xs text-amber-700 dark:text-amber-400">AI wasn&apos;t sure about this value</p>}
    </>
  );

  const textField = ({ k, label, mono, type = "text", inputMode }: { k: keyof ReviewPayload & string; label: string; mono?: boolean; type?: string; inputMode?: "decimal" }) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={k} className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</label>
      <input
        id={k}
        type={type}
        inputMode={inputMode}
        value={form[k] as string}
        disabled={readOnly}
        onChange={(e) => set(k, e.target.value as never)}
        aria-invalid={!!errorFor(k) || issueFor(k).some((i) => i.severity === "error") || undefined}
        className={cx(fieldClass(k), mono && "font-mono uppercase", inputMode && "text-right tabular-nums")}
      />
      {messages(k)}
    </div>
  );

  const general = issues.filter((i) => ["direction", "documentType", "uncertainFields", "lines", "placeOfSupply"].includes(i.field) || i.code === "duplicate");
  const errorCount = issues.filter((i) => i.severity === "error").length;

  return (
    <div className="flex flex-col gap-4">
      {state.error && <Alert>{state.error}</Alert>}
      {state.ok && state.message && <Alert kind="success">{state.message}</Alert>}
      {!readOnly && (
        errorCount > 0 ? (
          <Alert kind="warning">{errorCount} problem{errorCount === 1 ? "" : "s"} to fix before approving. Compare with the document on the left.</Alert>
        ) : (
          <Alert kind="success">All checks pass. Compare with the document, then approve.</Alert>
        )
      )}
      {general.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {general.map((i, n) => (
            <li key={n} className={i.severity === "error" ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}>
              {i.severity === "error" ? "✕" : "!"} {i.message}
            </li>
          ))}
        </ul>
      )}

      <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2" disabled={readOnly}>
        <div className="flex flex-col gap-1">
          <label htmlFor="direction" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">This invoice is a</label>
          <select id="direction" value={form.direction ?? ""} onChange={(e) => set("direction", (e.target.value || null) as ReviewPayload["direction"])} className={fieldClass("direction")}>
            <option value="">Choose…</option>
            <option value="PURCHASE">Purchase (bill from a supplier)</option>
            <option value="SALE">Sale (invoice you issued)</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="documentType" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Document type</label>
          <select id="documentType" value={form.documentType} onChange={(e) => set("documentType", e.target.value as ReviewPayload["documentType"])} className={fieldClass("documentType")}>
            <option value="TAX_INVOICE">Tax invoice</option>
            <option value="BILL_OF_SUPPLY">Bill of supply</option>
            <option value="CREDIT_NOTE">Credit note (not supported yet)</option>
            <option value="DEBIT_NOTE">Debit note (not supported yet)</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
        {textField({ k: "supplierName", label: "Supplier name" })}
        {textField({ k: "supplierGstin", label: "Supplier GSTIN", mono: true })}
        {textField({ k: "buyerName", label: "Buyer name" })}
        {textField({ k: "buyerGstin", label: "Buyer GSTIN", mono: true })}
        {textField({ k: "invoiceNumber", label: "Invoice number" })}
        {textField({ k: "invoiceDate", label: "Invoice date", type: "date" })}
        <div className="flex flex-col gap-1">
          <label htmlFor="placeOfSupply" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Place of supply</label>
          <select id="placeOfSupply" value={form.placeOfSupply} onChange={(e) => set("placeOfSupply", e.target.value)} className={fieldClass("placeOfSupply")}>
            {STATES.map(([code, name]) => (
              <option key={code} value={code}>{code ? `${code} · ${name}` : name}</option>
            ))}
          </select>
          {messages("placeOfSupply")}
        </div>
      </fieldset>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <caption className="mb-1 text-left text-xs font-medium text-zinc-600 dark:text-zinc-400">Line items (amounts in ₹)</caption>
          <thead className="text-left text-xs text-zinc-500">
            <tr>
              <th className="py-1 pr-1 font-medium">Description</th>
              <th className="w-20 px-1 font-medium">HSN</th>
              <th className="w-16 px-1 font-medium">Qty</th>
              <th className="w-24 px-1 font-medium">Rate ₹</th>
              <th className="w-16 px-1 font-medium">GST %</th>
              <th className="w-28 px-1 font-medium">Taxable ₹</th>
              <th className="w-24 px-1 font-medium">Tax ₹</th>
              {!readOnly && <th className="w-8" />}
            </tr>
          </thead>
          <tbody>
            {form.lines.map((line, i) => (
              <tr key={i} className="align-top">
                {(["description", "hsnCode", "quantity", "unitPrice", "taxRate", "taxableValue", "taxAmount"] as const).map((key) => (
                  <td key={key} className={key === "description" ? "py-1 pr-1" : "px-1 py-1"}>
                    <input
                      aria-label={`Line ${i + 1} ${key}`}
                      value={line[key]}
                      disabled={readOnly}
                      inputMode={key === "description" || key === "hsnCode" ? undefined : "decimal"}
                      onChange={(e) => setLine(i, key, e.target.value)}
                      className={cx(fieldClass(`lines.${i}.${key}`), key !== "description" && key !== "hsnCode" && "text-right tabular-nums")}
                    />
                    {messages(`lines.${i}.${key}`)}
                  </td>
                ))}
                {!readOnly && (
                  <td className="py-1">
                    <button type="button" aria-label={`Remove line ${i + 1}`} onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))} className="rounded px-2 py-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                      ×
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!readOnly && (
          <button type="button" onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, emptyLine] }))} className="mt-1 text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            + Add line
          </button>
        )}
      </div>

      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3" disabled={readOnly}>
        {textField({ k: "taxableValue", label: "Taxable value ₹", inputMode: "decimal" })}
        {textField({ k: "cgst", label: "CGST ₹", inputMode: "decimal" })}
        {textField({ k: "sgst", label: "SGST ₹", inputMode: "decimal" })}
        {textField({ k: "igst", label: "IGST ₹", inputMode: "decimal" })}
        {textField({ k: "roundOff", label: "Round-off ₹", inputMode: "decimal" })}
        {textField({ k: "total", label: "Grand total ₹", inputMode: "decimal" })}
      </fieldset>

      {!readOnly && (
        <>
          {uncertainFields.length > 0 && (
            <label className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950">
              <input type="checkbox" checked={form.confirmedUncertain} onChange={(e) => set("confirmedUncertain", e.target.checked)} className="mt-0.5" />
              <span>I checked the highlighted fields the AI wasn&apos;t sure about against the document.</span>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={pending} onClick={() => run(true)}>
              {pending ? "Saving…" : "Approve and post to ledger"}
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => run(false)}>
              Save corrections
            </Button>
            {confirmDiscard ? (
              <span className="ml-auto flex items-center gap-2 text-sm">
                Delete this invoice and its file?
                <Button type="button" variant="danger" disabled={pending} onClick={onDiscard}>
                  Yes, discard
                </Button>
                <Button type="button" variant="secondary" disabled={pending} onClick={() => setConfirmDiscard(false)}>
                  Keep
                </Button>
              </span>
            ) : (
              <Button type="button" variant="secondary" className="ml-auto" disabled={pending} onClick={() => setConfirmDiscard(true)}>
                Discard invoice
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
