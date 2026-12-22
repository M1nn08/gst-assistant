/**
 * GSTIN format validation.
 *
 * A regular taxpayer's GSTIN has 15 characters:
 *   2-digit state code · 10-character PAN · entity number · "Z" · check character
 * The check character is computed from the first 14 characters with the
 * mod-36 (Luhn mod N) method used by the GST network.
 *
 * Passing these checks means the number is well formed. It does NOT prove that
 * the GSTIN is registered or active; only the official GST portal (or an
 * authorised GST Suvidha Provider API) can confirm that.
 */

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** GST state and union-territory codes (first two digits of a GSTIN). */
export const GST_STATE_CODES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman and Diu",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh (before 2014)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
  "99": "Centre Jurisdiction",
};

export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = CHARS.indexOf(first14[i]);
    if (value < 0) return "";
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** Removes spaces and hyphens and upper-cases. */
export function normalizeGstin(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

export type GstinProblem = "length" | "pattern" | "state" | "checksum";

/** Returns null when the GSTIN is well formed, otherwise the first problem found. */
export function gstinProblem(raw: string): GstinProblem | null {
  const g = normalizeGstin(raw);
  if (g.length !== 15) return "length";
  if (!GSTIN_RE.test(g)) return "pattern";
  if (!(g.slice(0, 2) in GST_STATE_CODES)) return "state";
  if (gstinCheckChar(g.slice(0, 14)) !== g[14]) return "checksum";
  return null;
}

export function isValidGstin(raw: string): boolean {
  return gstinProblem(raw) === null;
}

export const GSTIN_PROBLEM_MESSAGES: Record<GstinProblem, string> = {
  length: "A GSTIN has exactly 15 characters",
  pattern: "This doesn't match the GSTIN pattern (state code, PAN, entity number, Z, check character)",
  state: "The first two digits are not a valid GST state code",
  checksum: "The last character (check digit) doesn't match. Check for a typo",
};

export function stateCodeOf(gstin: string): string {
  return normalizeGstin(gstin).slice(0, 2);
}

export function stateName(code: string): string {
  return GST_STATE_CODES[code] ?? `State ${code}`;
}
