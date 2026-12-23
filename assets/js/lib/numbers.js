// Numeric helpers for ratios, money rounding and number input parsing.

/** part / total, or 0 when the total is not positive. */
export const share = (part, total) => (total > 0 ? part / total : 0);

/** Rounds to whole cents. The epsilon nudge makes values like 1.005 round up as expected. */
export const round2 = x => Math.round((x + Math.sign(x) * Number.EPSILON) * 100) / 100;

/**
 * Splits `total` according to `shares` (which sum to 1) into cent amounts.
 * The last part absorbs the rounding difference, so the parts add up exactly to round2(total).
 */
export function splitAmount(total, shares) {
  const roundedTotal = round2(total);
  let assigned = 0;
  return shares.map((portion, index) => {
    if (index === shares.length - 1) return round2(roundedTotal - assigned);
    const part = round2(total * portion);
    assigned += part;
    return part;
  });
}

/** Dots that can only be thousands separators: "7.200", "1.234.567" – but not "0.360" or "1234.567". */
const THOUSANDS = /^-?[1-9]\d{0,2}(\.\d{3})+$/;

/**
 * Parses user input like "1.234,56", "1234,56", "1.234" (= 1234) or "1234.56".
 * Without a comma, a dot followed by exactly three digits separates thousands (German notation).
 * Empty input counts as 0; anything unparsable yields NaN.
 */
export function parseNumberInput(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return 0;
  const compact = raw.replace(/\s/g, "");
  const normalized = compact.includes(",") || THOUSANDS.test(compact) ? compact.replace(/\./g, "").replace(",", ".") : compact;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : NaN;
}
