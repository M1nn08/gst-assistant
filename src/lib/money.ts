/**
 * Money helpers. All amounts in the database are whole paise in 32-bit
 * integers, so no floating-point rounding ever reaches the books.
 */

/** Largest amount a single Int column holds: ₹2,14,74,836.47. */
export const MAX_PAISE = 2_147_483_647;

/**
 * Converts a rupee number (as printed, e.g. 1180.5) to integer paise.
 * toPrecision(15) removes binary floating-point noise first, so 1.005 rupees
 * becomes 101 paise, not 100 (1.005 * 100 is 100.49999999999999 in floats).
 */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) throw new RangeError("Amount is not a finite number");
  return Math.round(Number((rupees * 100).toPrecision(15)));
}

/** rupeesToPaise for nullable values; null stays null. */
export function toPaiseOrNull(rupees: number | null | undefined): number | null {
  return rupees == null ? null : rupeesToPaise(rupees);
}

/**
 * Parses an amount typed by a person: "1,180.50", "₹ 1180.5", "-0.40".
 * Returns paise, or null for an empty string. Throws on anything else.
 */
export function parseRupeesInput(raw: string): number | null {
  const s = raw.replace(/[₹,\s]/g, "").replace(/^Rs\.?/i, "");
  if (s === "") return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new RangeError(`"${raw}" is not an amount in rupees`);
  const negative = s.startsWith("-");
  const [whole, fraction = ""] = s.replace("-", "").split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) throw new RangeError("Amount is too large");
  return negative ? -paise : paise;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

/** ₹1,18,050.00 style formatting for display. */
export function formatPaise(paise: number | null | undefined): string {
  if (paise == null) return "—";
  return inr.format(paise / 100);
}

/** Plain rupee string for form fields and CSV: 1180.50, -0.40. */
export function paiseToRupeeString(paise: number | null | undefined): string {
  if (paise == null) return "";
  const negative = paise < 0;
  const abs = Math.abs(paise);
  return `${negative ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
