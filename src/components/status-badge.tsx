import { cx } from "@/components/ui";

const LABELS: Record<string, { label: string; className: string }> = {
  UPLOADED: { label: "Queued", className: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" },
  PROCESSING: { label: "Reading…", className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200" },
  NEEDS_REVIEW: { label: "Needs review", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  APPROVED: { label: "Approved", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
  FAILED: { label: "Failed", className: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = LABELS[status] ?? { label: status, className: "bg-zinc-100" };
  return <span className={cx("inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", s.className)}>{s.label}</span>;
}

export const STATUS_OPTIONS = Object.entries(LABELS).map(([value, { label }]) => ({ value, label }));
