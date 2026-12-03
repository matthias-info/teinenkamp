// Persists the raw input values in localStorage (this browser only).

import { INPUT_IDS } from "../model/steps.js";
import { $, showStatus } from "./dom.js";

const STORAGE_KEY = "eg-og-heizkosten-rechner-v1";

export function saveValues({ silent = false } = {}) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(INPUT_IDS.map(id => [id, $(id).value]))));
  if (!silent) showStatus("Lokal im Browser gespeichert.");
}

/** Older versions stored placeholders like "[Name Vermieter]"; they count as empty now. */
const legacyBlank = value => /^\[.*\]$/.test(String(value).trim()) ? "" : value;

/** Applies saved values to the form; returns true if there were any. */
export function loadValues() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return false;
  try {
    const data = JSON.parse(saved);
    INPUT_IDS.forEach(id => { if (id in data) $(id).value = legacyBlank(data[id]); });
    showStatus("Gespeicherte Werte geladen.");
    return true;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return false;
  }
}

export function clearValues() {
  localStorage.removeItem(STORAGE_KEY);
  showStatus("Neu begonnen – alle Eingaben gelöscht.");
}

// ---------- Backup file (export / import) ----------

const FILE_FORMAT = "heizkostenrechner-eg-og";
const MAX_VALUE_LENGTH = 500;

/** Downloads all inputs as a small JSON file (e.g. to move between devices or to keep a yearly backup). */
export function exportValuesToFile() {
  const values = Object.fromEntries(INPUT_IDS.map(id => [id, $(id).value]));
  const payload = { format: FILE_FORMAT, version: 1, savedAt: new Date().toISOString(), values };
  const period = (values.period || "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "eingaben";
  const name = `heizkosten-${period}-${new Date().toISOString().slice(0, 10)}.json`;

  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showStatus(`Gesichert als ${name}`);
}

/** Reads a backup file and returns its input values; throws an Error with a user-facing message if it is not valid. */
export async function readValuesFile(file) {
  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    throw new Error("Die Datei konnte nicht gelesen werden.");
  }
  if (payload?.format !== FILE_FORMAT || typeof payload.values !== "object" || payload.values === null) {
    throw new Error("Das ist keine Sicherungsdatei dieses Rechners.");
  }
  const values = {};
  INPUT_IDS.forEach(id => {
    const value = payload.values[id];
    if (typeof value === "string" && value.length <= MAX_VALUE_LENGTH) values[id] = legacyBlank(value);
  });
  return values;
}
