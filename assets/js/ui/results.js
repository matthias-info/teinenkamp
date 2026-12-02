// Result page: payments, costs per unit and the detailed calculation sections.

import { formatDate } from "../lib/dates.js";
import { escapeHtml, fmtEur, fmtNum, fmtPct } from "../lib/format.js";
import { share } from "../lib/numbers.js";
import { splitByTenant, tenancyLabel } from "../model/tenancy.js";
import { UNITS } from "../model/units.js";
import { $ } from "./dom.js";

// ---------- HTML building blocks ----------

/** Amount cell; zero amounts are greyed out, negative amounts highlighted. */
const cell = value => `<td class="${Math.abs(value) < 0.005 ? "zero" : value < 0 ? "neg" : ""}">${fmtEur(value)}</td>`;
/** Label cell with an optional explanation line below. */
const labelCell = (label, base) => `<td>${label}${base ? `<span class="base">${base}</span>` : ""}</td>`;
/** Row with EG, OG and total column. */
const row = (label, base, eg, og, cls = "") => `<tr class="${cls}">${labelCell(label, base)}${cell(eg)}${cell(og)}${cell(eg + og)}</tr>`;
const table = (head, body) =>
  `<div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
const section = (title, inner, open = false) => `<details class="card" ${open ? "open" : ""}><summary>${title}</summary>${inner}</details>`;
const payment = (from, to, amount, what) =>
  `<li><div><b>${from} zahlt an ${to}</b><span>${what}</span></div><strong>${fmtEur(amount)}</strong></li>`;

/** Gas settlement of one tenant with the landlord (back payment or credit). */
function gasPayment(name, cost, prepayment, balance) {
  const what = `Gas ${fmtEur(cost)} − Vorauszahlung ${fmtEur(prepayment)}`;
  return balance >= 0
    ? payment(name, "Vermieter", balance, `Nachzahlung: ${what}`)
    : payment("Vermieter", name, -balance, `Guthaben: ${what}`);
}

const SUM_HEAD = ["Position", "EG", "OG", "Gesamt"];

// ---------- Sections ----------

function overviewHtml(b, tenants) {
  const { eg, og } = b.units;
  const all = [...tenants.eg, ...tenants.og];
  const label = t => escapeHtml(tenancyLabel(t));
  const singleTenancies = tenants.eg.length === 1 && tenants.og.length === 1;
  const refunds = tenants.og.flatMap(o => o.refundTo.filter(r => r.amount > 0).map(r => payment(label(o), label(r.tenancy), r.amount,
    singleTenancies
      ? `Wasser/Abwasser ${fmtEur(o.water)} + Strom ${fmtEur(o.electricity)}, vom EG vorgelegt`
      : `Anteil Wasser/Abwasser und Strom für ${r.days} gemeinsame Tage, vom EG vorgelegt`)));
  const row2 = (title, a, c, cls = "") => `<tr class="${cls}"><td>${title}</td>${cell(a)}${cell(c)}</tr>`;

  return `
    <h3>Zahlungen</h3>
    <ul class="payments">
      ${all.map(t => gasPayment(label(t), t.total, t.prepayment, t.balance)).join("")}
      ${refunds.join("")}
    </ul>
    <h3>Kosten je Wohnung</h3>
    <div class="panel">${table(["", "EG", "OG"], [
      row2("Heizung und Warmwasser (Gas)", eg.gas, og.gas),
      row2("CO₂-Kosten (Mieteranteil)", eg.co2, og.co2),
      row2("Wasser/Abwasser", eg.water, og.water),
      row2("Allgemeinstrom", eg.electricity, og.electricity),
      row2("Summe", eg.total, og.total, "total"),
    ].join(""))}</div>
    <p class="small">Zusätzlich trägt der Vermieter ${fmtEur(b.co2Landlord)} CO₂-Kosten selbst (${fmtPct(b.stage.landlord)}, Stufe ${escapeHtml(b.stage.label)}).</p>`;
}

function gasHtml(b) {
  const v = b.values, { eg, og } = b.units;
  const areaSplit = `(${fmtPct(eg.areaShare)} / ${fmtPct(og.areaShare)})`;
  return table(SUM_HEAD, [
    `<tr>${labelCell("Gaskosten laut Rechnung", "inkl. CO₂-Kosten")}<td></td><td></td><td>${fmtEur(v.gasCost)}</td></tr>`,
    `<tr>${labelCell("abzüglich CO₂-Kosten", "separat nach CO₂KostAufG")}<td></td><td></td><td>− ${fmtEur(v.co2Cost)}</td></tr>`,
    row("Bereinigte Gaskosten", `${fmtNum(b.delivered)} kWh gelieferte Wärme`, eg.gas, og.gas, "total"),
    `<tr class="sep"><td colspan="4">Kostenblock Heizung</td></tr>`,
    row("Heizung gesamt", `${fmtNum(b.heatTotal)} kWh = ${fmtPct(share(b.heatTotal, b.delivered))} der Wärme`, eg.heatCost, og.heatCost),
    row("Grundkosten 30 %", `${fmtEur(b.heatBasePool)} nach Wohnfläche ${areaSplit}`, eg.heatBase, og.heatBase, "sub"),
    row("Verbrauchskosten 70 %", `${fmtEur(b.heatUsePool)} nach kWh (${fmtNum(v.heatEg)} / ${fmtNum(v.heatOg)})`, eg.heatUse, og.heatUse, "sub"),
    `<tr class="sep"><td colspan="4">Kostenblock Warmwasser</td></tr>`,
    row("Warmwasser gesamt", `${fmtNum(v.wwHeatTotal)} kWh = ${fmtPct(share(v.wwHeatTotal, b.delivered))} der Wärme`, eg.wwCost, og.wwCost),
    row("Grundkosten 30 %", `${fmtEur(b.wwBasePool)} nach Wohnfläche ${areaSplit}`, eg.wwBase, og.wwBase, "sub"),
    row("Verbrauchskosten 70 %", `${fmtEur(b.wwUsePool)} nach m³ (${fmtNum(v.wwEg)} / ${fmtNum(v.wwOg)})`, eg.wwUse, og.wwUse, "sub"),
    row("Bereinigter Gasanteil je Wohnung", fmtEur(b.netGas), eg.gas, og.gas, "total"),
  ].join(""));
}

function co2Html(b) {
  const v = b.values, { eg, og } = b.units;
  return table(["Position", "Vermieter", "EG", "OG", "Gesamt"], [
    `<tr><td colspan="5">CO₂-Ausstoß Gebäude<span class="base">${fmtNum(v.co2Kg)} kg ÷ ${fmtNum(b.totalArea)} m² × 12 ÷ ${fmtNum(v.billingMonths, 0)} Monate = <b>${fmtNum(b.specCo2)} kg CO₂/m²/a</b></span></td></tr>`,
    `<tr><td colspan="5">Stufe CO₂KostAufG<span class="base">${escapeHtml(b.stage.label)}: Vermieter ${fmtPct(b.stage.landlord)}, Mieter ${fmtPct(b.stage.tenant)}</span></td></tr>`,
    `<tr>${labelCell("Vermieteranteil", "trägt der Vermieter selbst")}${cell(b.co2Landlord)}${cell(0)}${cell(0)}${cell(b.co2Landlord)}</tr>`,
    `<tr>${labelCell("Mieteranteil", `${fmtEur(b.co2Tenant)} nach Wärme (${fmtPct(eg.demandShare)} / ${fmtPct(og.demandShare)})`)}${cell(0)}${cell(eg.co2)}${cell(og.co2)}${cell(b.co2Tenant)}</tr>`,
    `<tr class="total">${labelCell("CO₂-Kosten gesamt")}${cell(b.co2Landlord)}${cell(eg.co2)}${cell(og.co2)}${cell(v.co2Cost)}</tr>`,
  ].join(""));
}

function waterHtml(b) {
  const v = b.values, { eg, og } = b.units;
  return table(SUM_HEAD, [
    row("Frischwasser Warmwasser", `${fmtNum(b.wwM3)} m³ nach Verbrauch`, v.wwEg * v.freshPrice, v.wwOg * v.freshPrice),
    row("Frischwasser Nachfüllung Heizkreis", `${fmtNum(b.refill)} m³ 50/50`, b.refillFresh / 2, b.refillFresh / 2),
    row("Abwasser Warmwasser", `${fmtNum(b.wwM3)} m³ nach Verbrauch`, v.wwEg * v.wastePrice, v.wwOg * v.wastePrice),
    row("Abwasser Nachfüllung Heizkreis", `${fmtNum(b.refill)} m³ 50/50`, b.refillWaste / 2, b.refillWaste / 2),
    row("Wasser/Abwasser, zunächst vom EG bezahlt", `${fmtNum(v.feedWater)} m³, ${fmtEur(b.freshTotal + b.wasteTotal)}`, eg.water, og.water, "total"),
  ].join(""));
}

function powerHtml(b) {
  const v = b.values, { eg, og } = b.units;
  const demandSplit = `nach Wärme (${fmtPct(eg.demandShare)} / ${fmtPct(og.demandShare)})`;
  return table(SUM_HEAD, [
    row("Allgemeinstrom (Zählerstand gesamt)", `${fmtNum(v.electricityTotal)} kWh × ${fmtEur(v.electricityPrice)}/kWh`, eg.electricity, og.electricity),
    row("davon Heizungsstrom (abgezogen)", b.heatCorrected
      ? `${fmtNum(b.heatKwh)} kWh (App ${fmtNum(v.heatingElectricity)} kWh × ${fmtPct(b.heatFactor)} korrigiert), ${demandSplit}`
      : `${fmtNum(b.heatKwh)} kWh, ${demandSplit}`, eg.elHeat, og.elHeat, "sub"),
    row("davon Beleuchtung", `${fmtNum(b.restKwh)} kWh, 50/50`, b.elRestCost / 2, b.elRestCost / 2, "sub"),
    row("Strom, zunächst vom EG bezahlt", fmtEur(b.elTotalCost), eg.electricity, og.electricity, "total"),
  ].join(""));
}

/** Per-tenant split (§ 9b HeizkostenV); only rendered when a unit had a tenant change. */
function tenantChangeHtml(tenancies) {
  const rows = tenancies.map(t => `<tr>
      <td>${escapeHtml(UNITS[t.unit].label)}: ${escapeHtml(t.name)}<span class="base">${formatDate(t.from)} – ${formatDate(t.to)}, ${t.days} Tage</span></td>
      <td>${fmtNum(t.gradtag, 1)} ‰<span class="base">Tage ${fmtPct(t.shares.day)}</span></td>
      <td>${fmtNum(t.heat, 0)} kWh<span class="base">${fmtNum(t.ww, 3)} m³</span></td>
      ${cell(t.gas)}${cell(t.co2)}${cell(t.prepayment)}${cell(t.balance)}${cell(t.utilities)}</tr>`).join("");
  return `<div class="table-wrap"><table><thead><tr>
      <th>Mieter</th><th>Gradtage</th><th>Verbrauch</th><th>Heizung/WW</th><th>CO₂</th><th>Vorauszahlung</th><th>Saldo Gas</th><th>Wasser/Strom</th>
    </tr></thead><tbody>${rows}</tbody></table></div>
    <p class="small" style="padding:0 12px 12px">Verbrauchskosten nach Zwischenablesung, Grundkosten Heizung nach Gradtagszahlen (Jahr = 1000 ‰), Grundkosten Warmwasser nach Tagen (§ 9b HeizkostenV). Saldo positiv = Nachzahlung.</p>`;
}

/** Renders the complete result page for a building result. */
export function renderResults(building) {
  const b = building, v = b.values;
  const tenants = splitByTenant(b);
  const changedTenancies = [...tenants.eg, ...tenants.og].filter(t => t.count > 1);

  $("results").innerHTML = `
    <h2>Ergebnis${v.period ? ` ${escapeHtml(v.period)}` : ""}</h2>
    ${overviewHtml(b, tenants)}
    <h3>Rechenwege</h3>
    ${section("1. Gas ohne CO₂-Kosten (Wärmemenge und 30/70-Regel)", gasHtml(b))}
    ${section("2. CO₂-Kosten (CO₂-Kostenaufteilungsgesetz)", co2Html(b))}
    ${section("3. Wasser/Abwasser (Kaltwasser für Warmwasser/Heizung über EG)", waterHtml(b))}
    ${section("4. Strom (Allgemeinstrom über EG, Heizungsstrom abgezogen)", powerHtml(b))}
    ${changedTenancies.length ? section("5. Aufteilung bei Mieterwechsel (§ 9b HeizkostenV)", tenantChangeHtml(changedTenancies), true) : ""}`;
}
