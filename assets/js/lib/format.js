// Formatting for display (German locale) and HTML escaping.

/** 1234.5 → "1.234,50 €" */
export const fmtEur = value => value.toLocaleString("de-DE", { style: "currency", currency: "EUR" });

/** Fixed number of decimals with German separators. */
export const fmtNum = (value, decimals = 2) =>
  value.toLocaleString("de-DE", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** 0.125 → "12,50 %" */
export const fmtPct = ratio => `${fmtNum(ratio * 100)} %`;

const HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const escapeHtml = text => String(text).replace(/[&<>"]/g, ch => HTML_ENTITIES[ch]);

/** Placeholder values are written in square brackets, e.g. "[Name Vermieter]". */
export const isPlaceholder = text => /^\[.*\]$/.test(String(text ?? "").trim());
