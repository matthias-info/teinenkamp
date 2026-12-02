// Date fields: values stay "DD.MM.YYYY" text (placeholders like "[TT.MM.JJJJ]" remain possible).
// A calendar button opens the native date picker, and typed shortcuts are normalized on blur.

import { addDays, daysInclusive, formatDate, parseDate } from "../lib/dates.js";
import { DATE_IDS } from "../model/steps.js";
import { $ } from "./dom.js";

const toIso = date => (date
  ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
  : "");
const fromIso = iso => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
};

/**
 * Lenient date parsing for typed input: "1.1.25", "01.01.2025", "01012025", "2025-01-01".
 * Two-digit years are read as 20xx. Returns a Date or null.
 */
export function parseDateLenient(text) {
  const raw = String(text ?? "").trim();
  let match;
  if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw))) return parseDate(`${match[3]}.${match[2]}.${match[1]}`);
  if ((match = /^(\d{2})(\d{2})(\d{4})$/.exec(raw))) return parseDate(`${match[1]}.${match[2]}.${match[3]}`);
  if ((match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(raw)))
    return parseDate(`${match[1]}.${match[2]}.${match[3].length === 2 ? "20" + match[3] : match[3]}`);
  return null;
}

/** Rewrites a typed date in the canonical "DD.MM.YYYY" form. Returns true if the value changed. */
export function normalizeDateInput(id) {
  const date = parseDateLenient($(id).value);
  const formatted = date ? formatDate(date) : null;
  if (!formatted || formatted === $(id).value) return false;
  $(id).value = formatted;
  return true;
}

/** Writes a date into a field as if the user typed it (fires input + change). */
function setDateValue(id, date) {
  $(id).value = formatDate(date);
  $(id).dispatchEvent(new Event("input", { bubbles: true }));
  $(id).dispatchEvent(new Event("change", { bubbles: true }));
}

/** Allowed range for the picker: move-out dates must lie within the billing period, before its end. */
function pickerRange(id) {
  if (!/T\dOut$/.test(id)) return { min: "", max: "" };
  const from = parseDate($("periodFrom").value), to = parseDate($("periodTo").value);
  return { min: toIso(from), max: to ? toIso(addDays(to, -1)) : "" };
}

function openPicker(id) {
  const picker = $(`${id}-picker`);
  const current = parseDateLenient($(id).value);
  const { min, max } = pickerRange(id);
  picker.min = min;
  picker.max = max;
  picker.value = current ? toIso(current) : min;
  try {
    picker.showPicker();                        // all current browsers
  } catch {
    picker.focus(); picker.click();             // older Safari: fall back to focusing the native input
  }
}

export function initDateInputs() {
  for (const id of DATE_IDS) {
    $(id).addEventListener("blur", () => {
      if (normalizeDateInput(id)) $(id).dispatchEvent(new Event("input", { bubbles: true }));
    });
    $(`${id}-picker`).addEventListener("change", event => {
      if (event.target.value) setDateValue(id, fromIso(event.target.value));
    });
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-date-for]");
    if (button) openPicker(button.dataset.dateFor);
  });
}

/** Billing months derived from the period dates (rounded; the validation allows ± 0.6). */
export function monthsBetween(fromText, toText) {
  const from = parseDate(fromText), to = parseDate(toText);
  if (!from || !to || to <= from) return null;
  return Math.max(1, Math.round(daysInclusive(from, to) / 30.4375));
}
