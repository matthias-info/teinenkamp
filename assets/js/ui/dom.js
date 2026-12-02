// DOM access shared by all UI modules: element lookup, reading the form, status line.

import { parseNumberInput } from "../lib/numbers.js";
import { INPUT_IDS, TEXT_IDS } from "../model/steps.js";
import { UNIT_KEYS, hasTenantChange, tenantCount, tenantField, unitField } from "../model/units.js";

export const $ = id => document.getElementById(id);

/** Parsed number of an input: "" → 0, invalid → NaN. */
export const readNumber = id => parseNumberInput($(id).value);

/**
 * Reads all inputs into a plain object (numbers parsed, text trimmed).
 * With a tenant change, a unit's gas prepayment is the sum of its tenants' prepayments.
 */
export function readValues() {
  const values = Object.fromEntries(INPUT_IDS.map(id => [id, TEXT_IDS.has(id) ? $(id).value.trim() : readNumber(id)]));
  for (const unit of UNIT_KEYS) {
    if (!hasTenantChange(values, unit)) continue;
    let sum = 0;
    for (let i = 1; i <= tenantCount(values, unit); i++) sum += values[tenantField(unit, i, "Prepay")] || 0;
    values[unitField("gasPrepay", unit)] = sum;
  }
  return values;
}

let statusTimer;
/** Shows a short message in the status line for four seconds. */
export function showStatus(message) {
  $("status").textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $("status").textContent = ""; }, 4000);
}
