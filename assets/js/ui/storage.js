// Persists the raw input values in localStorage (this browser only).

import { INPUT_IDS } from "../model/steps.js";
import { $, showStatus } from "./dom.js";

const STORAGE_KEY = "eg-og-heizkosten-rechner-v1";

export function saveValues({ silent = false } = {}) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(INPUT_IDS.map(id => [id, $(id).value]))));
  if (!silent) showStatus("Lokal im Browser gespeichert.");
}

export function loadValues() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return;
  try {
    const data = JSON.parse(saved);
    INPUT_IDS.forEach(id => { if (id in data) $(id).value = data[id]; });
    showStatus("Gespeicherte Werte geladen.");
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

export function clearValues() {
  localStorage.removeItem(STORAGE_KEY);
  showStatus("Gespeicherte Werte gelöscht.");
}
