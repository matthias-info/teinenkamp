// Plausibility checks. Returns [fieldId, message] pairs in a stable order;
// the wizard shows those that belong to the current step.

import { addDays, daysInclusive, formatDate, parseDate } from "../lib/dates.js";
import { fmtNum } from "../lib/format.js";
import { INPUT_IDS, LABELS, TEXT_IDS, isFieldShown } from "./steps.js";
import { UNIT_KEYS, hasTenantChange, tenantCount, tenantField, unitField } from "./units.js";

const AVERAGE_MONTH_DAYS = 30.4375;

export function validate(values) {
  const formatErrors = [...numberFormatErrors(values), ...dateFormatErrors(values)];
  if (formatErrors.length) return formatErrors;   // later checks rely on well-formed values

  const from = parseDate(values.periodFrom), to = parseDate(values.periodTo);
  return [
    ...periodErrors(values, from, to),
    ...tenantChangeErrors(values, from, to),
    ...costErrors(values),
    ...ibanErrors(values),
  ];
}

/** ISO 13616 check: country code, check digits, length (22 for Germany) and the mod-97 checksum. */
export function isValidIban(text) {
  const iban = String(text).replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith("DE") && iban.length !== 22) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, c => c.charCodeAt(0) - 55);
  let remainder = 0;
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

function ibanErrors(v) {
  if (!v.landlordIban || isValidIban(v.landlordIban)) return [];
  return [["landlordIban", "Diese IBAN ist ungültig. Bitte Länge und Ziffern prüfen (Prüfsumme stimmt nicht)."]];
}

function numberFormatErrors(v) {
  return INPUT_IDS
    .filter(id => !TEXT_IDS.has(id) && isFieldShown(id, v) && Number.isNaN(v[id]))
    .map(id => [id, `${LABELS[id]} ist keine gültige Zahl.`]);
}

function dateFormatErrors(v) {
  const dateIds = ["periodFrom", "periodTo", "billDate"];
  for (const unit of UNIT_KEYS)
    for (let i = 1; i < tenantCount(v, unit); i++) dateIds.push(tenantField(unit, i, "Out"));
  return dateIds
    .filter(id => v[id] && !parseDate(v[id]))
    .map(id => [id, `${LABELS[id]}: bitte als TT.MM.JJJJ eintragen.`]);
}

function periodErrors(v, from, to) {
  const errors = [];
  if (!from || !to) return errors;
  const days = daysInclusive(from, to);
  if (to <= from) errors.push(["periodTo", "Ende des Abrechnungszeitraums muss nach dem Beginn liegen."]);
  if (days > 366) errors.push(["periodTo", "Der Abrechnungszeitraum darf höchstens 12 Monate umfassen (§ 556 Abs. 3 BGB)."]);
  if (to > from && Math.abs(days / AVERAGE_MONTH_DAYS - v.billingMonths) > 0.6)
    errors.push(["billingMonths", `Die Dauer passt nicht zum Zeitraum ${formatDate(from)} – ${formatDate(to)} (${fmtNum(days / AVERAGE_MONTH_DAYS, 1)} Monate).`]);
  return errors;
}

/** § 9b HeizkostenV: exact period, move-out dates in order, interim readings within the annual values. */
function tenantChangeErrors(v, from, to) {
  const errors = [];
  if (v.changeMode === "none") return errors;
  if (!from) errors.push(["periodFrom", "Bei einem Mieterwechsel wird der genaue Beginn des Abrechnungszeitraums benötigt."]);
  if (!to) errors.push(["periodTo", "Bei einem Mieterwechsel wird das genaue Ende des Abrechnungszeitraums benötigt."]);

  for (const unit of UNIT_KEYS) {
    if (!hasTenantChange(v, unit)) continue;
    const UNIT = unit.toUpperCase(), count = tenantCount(v, unit);
    const id = (i, key) => tenantField(unit, i, key);
    let previousOut = from ? addDays(from, -1) : null, heatBefore = 0, wwBefore = 0;

    for (let i = 1; i <= count; i++) {
      if ((v[id(i, "Prepay")] || 0) < 0) errors.push([id(i, "Prepay"), `${LABELS[id(i, "Prepay")]} darf nicht negativ sein.`]);
      if (i === count) break;   // the last tenant has no move-out date and no own readings

      const out = parseDate(v[id(i, "Out")]);
      if (out && from && to) {
        if (out < from || out >= to)
          errors.push([id(i, "Out"), `${LABELS[id(i, "Out")]} muss im Abrechnungszeitraum liegen und vor dessen Ende (${formatDate(to)}).`]);
        else if (previousOut && out <= previousOut)
          errors.push([id(i, "Out"), `${LABELS[id(i, "Out")]} muss nach dem Auszug des vorherigen Mieters liegen.`]);
      }
      if (out) previousOut = out;
      for (const key of ["Heat", "Ww"])
        if (v[id(i, key)] < 0) errors.push([id(i, key), `${LABELS[id(i, key)]} darf nicht negativ sein.`]);
      heatBefore += v[id(i, "Heat")] || 0;
      wwBefore += v[id(i, "Ww")] || 0;
    }

    const annualHeat = v[unitField("heat", unit)], annualWw = v[unitField("ww", unit)];
    if (heatBefore > annualHeat + 1e-9)
      errors.push([id(count - 1, "Heat"), `Die Wärme der Vormieter im ${UNIT} (${fmtNum(heatBefore, 0)} kWh) ist größer als der Jahresverbrauch ${UNIT} (${fmtNum(annualHeat, 0)} kWh, Schritt „Wärme & Warmwasser“).`]);
    if (wwBefore > annualWw + 1e-9)
      errors.push([id(count - 1, "Ww"), `Das Warmwasser der Vormieter im ${UNIT} (${fmtNum(wwBefore, 3)} m³) ist größer als der Jahresverbrauch ${UNIT} (${fmtNum(annualWw, 3)} m³).`]);
  }
  return errors;
}

function costErrors(v) {
  const errors = [];
  const mustNotBeNegative = id => { if (v[id] < 0) errors.push([id, `${LABELS[id]} darf nicht negativ sein.`]); };

  ["gasKwh", "gasVat", "gasEnergyTax", "prevEg", "prevOg"].forEach(mustNotBeNegative);
  for (const id of ["areaEg", "areaOg", "gasCost", "billingMonths"])
    if (v[id] <= 0) errors.push([id, `${LABELS[id]} muss größer als 0 sein.`]);
  ["co2Cost", "co2Kg", "gasPrepayEg", "gasPrepayOg"].forEach(mustNotBeNegative);

  if (v.co2Cost > v.gasCost) errors.push(["co2Cost", "CO₂-Kosten dürfen nicht höher sein als die Gaskosten."]);
  if (v.co2Cost > 0 && v.co2Kg <= 0) errors.push(["co2Kg", "Für die CO₂-Aufteilung bitte den CO₂-Ausstoß eintragen."]);
  if (v.lightShare < 0 || v.lightShare > 100) errors.push(["lightShare", "Anteil Beleuchtung muss zwischen 0 und 100 % liegen."]);
  if (v.heatingElectricity < 0) errors.push(["heatingElectricity", "Heizungsstrom darf nicht negativ sein."]);
  if (v.feedWater < v.wwEg + v.wwOg) errors.push(["feedWater", "Zwischenzähler ist kleiner als die Summe der Warmwasserzähler."]);
  if (v.gasCost > 0 && v.heatEg + v.heatOg + v.wwHeatTotal <= 0) errors.push(["heatEg", "Mindestens eine Wärmemenge muss eingetragen sein."]);
  if (v.wwHeatTotal > 0 && v.wwEg + v.wwOg <= 0) errors.push(["wwEg", "Warmwasserzähler EG/OG fehlen."]);
  return errors;
}
