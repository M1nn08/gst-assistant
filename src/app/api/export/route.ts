import { requireBusinessForApi } from "@/lib/session";
import { buildGstCsv } from "@/lib/summary";
import { monthlySummary } from "@/lib/summary-queries";

/** GET /api/export?month=YYYY-MM: the signed-in owner's monthly GST summary as CSV. */
export async function GET(request: Request) {
  const auth = await requireBusinessForApi();
  if ("error" in auth) return auth.error;

  const month = new URL(request.url).searchParams.get("month") ?? "";
  const data = await monthlySummary(auth.business.id, month);
  if (!data) return Response.json({ error: "month must look like 2026-11" }, { status: 400 });

  return new Response(buildGstCsv(month, data.rows, data.summary), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gst-summary-${month}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
