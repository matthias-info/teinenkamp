// DOM-Zugriff: Werte einlesen, Statusmeldung
import { changed, inputIds, tenantCount, textIds } from "../model/fields.js";

export const $ = id => document.getElementById(id);

export function parseNumber(id) {
  const raw = $(id).value.trim();
  if (!raw) return 0;
  const c = raw.replace(/\s/g, "");
  const n = Number(c.includes(",") ? c.replace(/\./g, "").replace(",", ".") : c);
  return Number.isFinite(n) ? n : NaN;
}
export function collect() {
  const v = Object.fromEntries(inputIds.map(id => [id, textIds.has(id) ? $(id).value.trim() : parseNumber(id)]));
  // Bei Mieterwechsel: Vorauszahlungen der Wohnung = Summe der Mieter
  for (const u of ["eg", "og"]) if (changed(v, u)) {
    let sum = 0;
    for (let i = 1; i <= tenantCount(v, u); i++) sum += v[`${u}T${i}Prepay`] || 0;
    v[u === "eg" ? "gasPrepayEg" : "gasPrepayOg"] = sum;
  }
  return v;
}

export const say = msg => { $("status").textContent = msg; clearTimeout(say.t); say.t = setTimeout(() => $("status").textContent = "", 4000); };
