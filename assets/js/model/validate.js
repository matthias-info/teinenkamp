// Plausibilitätsprüfung aller Eingaben
import { addDays, daysIncl, fmtDate, isPlaceholder, num, parseDate } from "../lib/format.js";
import { changed, inputIds, isShown, labelOf, tenantCount, textIds } from "./fields.js";

export function validate(v) {
  const e = [];
  for (const id of inputIds) if (!textIds.has(id) && isShown(id, v) && Number.isNaN(v[id])) e.push([id, `${labelOf[id]} ist keine gültige Zahl.`]);
  const dateIds = ["periodFrom", "periodTo", "billDate"];
  for (const u of ["eg", "og"]) for (let i = 1; i < tenantCount(v, u); i++) dateIds.push(`${u}T${i}Out`);
  for (const id of dateIds)
    if (v[id] && !isPlaceholder(v[id]) && !parseDate(v[id])) e.push([id, `${labelOf[id]}: bitte als TT.MM.JJJJ eintragen.`]);
  if (e.length) return e;
  const from = parseDate(v.periodFrom), to = parseDate(v.periodTo);
  if (from && to && to <= from) e.push(["periodTo", "Ende des Abrechnungszeitraums muss nach dem Beginn liegen."]);
  if (from && to && daysIncl(from, to) > 366) e.push(["periodTo", "Der Abrechnungszeitraum darf höchstens 12 Monate umfassen (§ 556 Abs. 3 BGB)."]);
  if (from && to && to > from && Math.abs(daysIncl(from, to) / 30.4375 - v.billingMonths) > 0.6)
    e.push(["billingMonths", `Die Dauer passt nicht zum Zeitraum ${fmtDate(from)} – ${fmtDate(to)} (${num(daysIncl(from, to) / 30.4375, 1)} Monate).`]);

  // Mieterwechsel (§ 9b HeizkostenV)
  if (v.changeMode !== "none") {
    if (!from) e.push(["periodFrom", "Bei einem Mieterwechsel wird der genaue Beginn des Abrechnungszeitraums benötigt."]);
    if (!to) e.push(["periodTo", "Bei einem Mieterwechsel wird das genaue Ende des Abrechnungszeitraums benötigt."]);
    for (const u of ["eg", "og"]) {
      if (!changed(v, u)) continue;
      const U = u.toUpperCase(), n = tenantCount(v, u), Cap = u === "eg" ? "Eg" : "Og";
      let prev = from ? addDays(from, -1) : null, heatSum = 0, wwSum = 0;
      for (let i = 1; i <= n; i++) {
        const nameId = `${u}T${i}Name`;
        if (v[nameId] && isPlaceholder(v[nameId])) e.push([nameId, `${labelOf[nameId]} bitte eintragen.`]);
        if ((v[`${u}T${i}Prepay`] || 0) < 0) e.push([`${u}T${i}Prepay`, `${labelOf[`${u}T${i}Prepay`]} darf nicht negativ sein.`]);
        if (i === n) break;
        const outId = `${u}T${i}Out`, out = parseDate(v[outId]);
        if (out && from && to) {
          if (out < from || out >= to) e.push([outId, `${labelOf[outId]} muss im Abrechnungszeitraum liegen und vor dessen Ende (${fmtDate(to)}).`]);
          else if (prev && out <= prev) e.push([outId, `${labelOf[outId]} muss nach dem Auszug des vorherigen Mieters liegen.`]);
        }
        if (out) prev = out;
        for (const [k, word] of [["Heat", "Wärme"], ["Ww", "Warmwasser"]])
          if (v[`${u}T${i}${k}`] < 0) e.push([`${u}T${i}${k}`, `${labelOf[`${u}T${i}${k}`]} darf nicht negativ sein.`]);
        heatSum += v[`${u}T${i}Heat`] || 0; wwSum += v[`${u}T${i}Ww`] || 0;
      }
      if (heatSum > v["heat" + Cap] + 1e-9)
        e.push([`${u}T${n - 1}Heat`, `Die Wärme der Vormieter im ${U} (${num(heatSum, 0)} kWh) ist größer als der Jahresverbrauch ${U} (${num(v["heat" + Cap], 0)} kWh, Schritt „Wärme & Warmwasser“).`]);
      if (wwSum > v["ww" + Cap] + 1e-9)
        e.push([`${u}T${n - 1}Ww`, `Das Warmwasser der Vormieter im ${U} (${num(wwSum, 3)} m³) ist größer als der Jahresverbrauch ${U} (${num(v["ww" + Cap], 3)} m³).`]);
    }
  }
  for (const id of ["gasKwh", "gasVat", "gasEnergyTax", "prevEg", "prevOg"]) if (v[id] < 0) e.push([id, `${labelOf[id]} darf nicht negativ sein.`]);
  for (const id of ["areaEg", "areaOg", "gasCost", "billingMonths"]) if (v[id] <= 0) e.push([id, `${labelOf[id]} muss größer als 0 sein.`]);
  for (const id of ["co2Cost", "co2Kg", "gasPrepayEg", "gasPrepayOg"]) if (v[id] < 0) e.push([id, `${labelOf[id]} darf nicht negativ sein.`]);
  if (v.co2Cost > v.gasCost) e.push(["co2Cost", "CO₂-Kosten dürfen nicht höher sein als die Gaskosten."]);
  if (v.co2Cost > 0 && v.co2Kg <= 0) e.push(["co2Kg", "Für die CO₂-Aufteilung bitte den CO₂-Ausstoß eintragen."]);
  if (v.lightShare < 0 || v.lightShare > 100) e.push(["lightShare", "Anteil Beleuchtung muss zwischen 0 und 100 % liegen."]);
  if (v.heatingElectricity < 0) e.push(["heatingElectricity", "Heizungsstrom darf nicht negativ sein."]);
  if (v.feedWater < v.wwEg + v.wwOg) e.push(["feedWater", "Zwischenzähler ist kleiner als die Summe der Warmwasserzähler."]);
  if (v.gasCost > 0 && v.heatEg + v.heatOg + v.wwHeatTotal <= 0) e.push(["heatEg", "Mindestens eine Wärmemenge muss eingetragen sein."]);
  if (v.wwHeatTotal > 0 && v.wwEg + v.wwOg <= 0) e.push(["wwEg", "Warmwasserzähler EG/OG fehlen."]);
  return e;
}
