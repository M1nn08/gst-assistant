/** How long an invoice may stay in PROCESSING before it counts as interrupted and can be retried. */
export const STALE_PROCESSING_MS = 10 * 60 * 1000;

export function isStaleProcessing(status: string, updatedAt: Date, now = Date.now()): boolean {
  return status === "PROCESSING" && now - updatedAt.getTime() > STALE_PROCESSING_MS;
}
