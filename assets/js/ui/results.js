// Ergebnisseite
import { esc, eur, fmtDate, num, pct, share } from "../lib/format.js";
import { computeTenants, segLabel } from "../model/tenants.js";
import { $ } from "./dom.js";

export const cell = v => `<td class="${Math.abs(v) < 0.005 ? "zero" : v < 0 ? "neg" : ""}">${eur(v)}</td>`;
// ---------- Darstellung ----------
export const lbl = (label, base) => `<td>${label}${base ? `<span class="base">${base}</span>` : ""}</td>`;
export const row = (label, base, eg, og, cls = "") =>
  `<tr class="${cls}">${lbl(label, base)}${cell(eg)}${cell(og)}${cell(eg + og)}</tr>`;
export const table = (head, body) => `<div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
export const section = (title, inner, open = false) => `<details class="card" ${open ? "open" : ""}><summary>${title}</summary>${inner}</details>`;
export const payment = (from, to, amount, what) =>
  `<li><div><b>${from} zahlt an ${to}</b><span>${what}</span></div><strong>${eur(amount)}</strong></li>`;

export function gasPayment(name, cost, prepay, bal) {
  const what = `Gas ${eur(cost)} − Vorauszahlung ${eur(prepay)}`;
  return bal >= 0
    ? payment(name, "Vermieter", bal, `Nachzahlung: ${what}`)
    : payment("Vermieter", name, -bal, `Guthaben: ${what}`);
}

export function render(r) {
  const v = r.v;
  const head5 = ["Position", "EG", "OG", "Gesamt"];
  const row2 = (label, eg, og, cls = "") => `<tr class="${cls}"><td>${label}</td>${cell(eg)}${cell(og)}</tr>`;

  const t = computeTenants(r);
  const segs = [...t.eg, ...t.og];
  const anyChange = segs.some(sg => sg.n > 1);
  const L = sg => esc(segLabel(sg));
  const refunds = t.og.flatMap(o => o.refundTo.filter(x => x.amount > 0).map(x => payment(L(o), L(x.seg), x.amount,
    t.eg.length === 1 && t.og.length === 1
      ? `Wasser/Abwasser ${eur(o.water)} + Strom ${eur(o.el)}, vom EG vorgelegt`
      : `Anteil Wasser/Abwasser und Strom für ${x.days} gemeinsame Tage, vom EG vorgelegt`)));
  const overview = `
    <h3>Zahlungen</h3>
    <ul class="payments">
      ${segs.map(sg => gasPayment(L(sg), sg.total, sg.prepayR, sg.balance)).join("")}
      ${refunds.join("")}
    </ul>
    <h3>Kosten je Wohnung</h3>
    <div class="panel">${table(["", "EG", "OG"], [
      row2("Heizung und Warmwasser (Gas)", r.gasEg, r.gasOg),
      row2("CO₂-Kosten (Mieteranteil)", r.co2Eg, r.co2Og),
      row2("Wasser/Abwasser", r.waterEg, r.waterOg),
      row2("Allgemeinstrom", r.elEg, r.elOg),
      row2("Summe", r.totEg, r.totOg, "total"),
    ].join(""))}</div>
    <p class="small">Zusätzlich trägt der Vermieter ${eur(r.co2Landlord)} CO₂-Kosten selbst (${pct(r.stage.landlord)}, Stufe ${esc(r.stage.label)}).</p>`;

  const gas = table(head5, [
    `<tr>${lbl("Gaskosten laut Rechnung", "inkl. CO₂-Kosten")}<td></td><td></td><td>${eur(v.gasCost)}</td></tr>`,
    `<tr>${lbl("abzüglich CO₂-Kosten", "separat nach CO₂KostAufG")}<td></td><td></td><td>− ${eur(v.co2Cost)}</td></tr>`,
    row("Bereinigte Gaskosten", `${num(r.delivered)} kWh gelieferte Wärme`, r.gasEg, r.gasOg, "total"),
    `<tr class="sep"><td colspan="4">Kostenblock Heizung</td></tr>`,
    row("Heizung gesamt", `${num(r.heatTotal)} kWh = ${pct(share(r.heatTotal, r.delivered))} der Wärme`, r.heatEgCost, r.heatOgCost),
    row("Grundkosten 30 %", `${eur(r.heatBasePool)} nach Wohnfläche (${pct(r.aEg)} / ${pct(r.aOg)})`, r.heatBaseEg, r.heatBaseOg, "sub"),
    row("Verbrauchskosten 70 %", `${eur(r.heatUsePool)} nach kWh (${num(v.heatEg)} / ${num(v.heatOg)})`, r.heatUseEg, r.heatUseOg, "sub"),
    `<tr class="sep"><td colspan="4">Kostenblock Warmwasser</td></tr>`,
    row("Warmwasser gesamt", `${num(v.wwHeatTotal)} kWh = ${pct(share(v.wwHeatTotal, r.delivered))} der Wärme`, r.wwEgCost, r.wwOgCost),
    row("Grundkosten 30 %", `${eur(r.wwBasePool)} nach Wohnfläche (${pct(r.aEg)} / ${pct(r.aOg)})`, r.wwBaseEg, r.wwBaseOg, "sub"),
    row("Verbrauchskosten 70 %", `${eur(r.wwUsePool)} nach m³ (${num(v.wwEg)} / ${num(v.wwOg)})`, r.wwUseEg, r.wwUseOg, "sub"),
    row("Bereinigter Gasanteil je Wohnung", eur(r.netGas), r.gasEg, r.gasOg, "total"),
  ].join(""));

  const co2 = table(["Position", "Vermieter", "EG", "OG", "Gesamt"], [
    `<tr><td colspan="5">CO₂-Ausstoß Gebäude<span class="base">${num(v.co2Kg)} kg ÷ ${num(r.totalArea)} m² × 12 ÷ ${num(v.billingMonths, 0)} Monate = <b>${num(r.specCo2)} kg CO₂/m²/a</b></span></td></tr>`,
    `<tr><td colspan="5">Stufe CO₂KostAufG<span class="base">${esc(r.stage.label)}: Vermieter ${pct(r.stage.landlord)}, Mieter ${pct(r.stage.tenant)}</span></td></tr>`,
    `<tr>${lbl("Vermieteranteil", "trägt der Vermieter selbst")}${cell(r.co2Landlord)}${cell(0)}${cell(0)}${cell(r.co2Landlord)}</tr>`,
    `<tr>${lbl("Mieteranteil", `${eur(r.co2Tenant)} nach Wärme (${pct(r.dsEg)} / ${pct(r.dsOg)})`)}${cell(0)}${cell(r.co2Eg)}${cell(r.co2Og)}${cell(r.co2Tenant)}</tr>`,
    `<tr class="total">${lbl("CO₂-Kosten gesamt")}${cell(r.co2Landlord)}${cell(r.co2Eg)}${cell(r.co2Og)}${cell(v.co2Cost)}</tr>`,
  ].join(""));

  const water = table(head5, [
    row("Frischwasser Warmwasser", `${num(r.wwM3)} m³ nach Verbrauch`, v.wwEg * v.freshPrice, v.wwOg * v.freshPrice),
    row("Frischwasser Nachfüllung Heizkreis", `${num(r.refill)} m³ 50/50`, r.refillFresh / 2, r.refillFresh / 2),
    row("Abwasser Warmwasser", `${num(r.wwM3)} m³ nach Verbrauch`, v.wwEg * v.wastePrice, v.wwOg * v.wastePrice),
    row("Abwasser Nachfüllung Heizkreis", `${num(r.refill)} m³ 50/50`, r.refillWaste / 2, r.refillWaste / 2),
    row("Wasser/Abwasser, zunächst vom EG bezahlt", `${num(v.feedWater)} m³, ${eur(r.freshTotal + r.wasteTotal)}`, r.waterEg, r.waterOg, "total"),
  ].join(""));

  const power = table(head5, [
    row("Allgemeinstrom (Zählerstand gesamt)", `${num(v.electricityTotal)} kWh × ${eur(v.electricityPrice)}/kWh`, r.elEg, r.elOg),
    row("davon Heizungsstrom (abgezogen)", r.heatCorrected
      ? `${num(r.heatKwh)} kWh (App ${num(v.heatingElectricity)} kWh × ${pct(r.heatFactor)} korrigiert), nach Wärme (${pct(r.dsEg)} / ${pct(r.dsOg)})`
      : `${num(r.heatKwh)} kWh, nach Wärme (${pct(r.dsEg)} / ${pct(r.dsOg)})`, r.elHeatEg, r.elHeatOg, "sub"),
    row("davon Beleuchtung", `${num(r.restKwh)} kWh, 50/50`, r.elRestCost / 2, r.elRestCost / 2, "sub"),
    row("Strom, zunächst vom EG bezahlt", eur(r.elTotalCost), r.elEg, r.elOg, "total"),
  ].join(""));

  // Aufteilung bei Mieterwechsel
  const tenantRows = segs.filter(sg => sg.n > 1).map(sg => `<tr>
      <td>${esc(sg.u.toUpperCase())}: ${esc(sg.name)}<span class="base">${fmtDate(sg.from)} – ${fmtDate(sg.to)}, ${sg.days} Tage</span></td>
      <td>${num(sg.gtVal, 1)} ‰<span class="base">Tage ${pct(sg.share.day)}</span></td>
      <td>${num(sg.heat, 0)} kWh<span class="base">${num(sg.ww, 3)} m³</span></td>
      ${cell(sg.gas)}${cell(sg.co2)}${cell(sg.prepayR)}${cell(sg.balance)}${cell(sg.util)}</tr>`).join("");
  const tenants = anyChange ? `<div class="table-wrap"><table><thead><tr>
      <th>Mieter</th><th>Gradtage</th><th>Verbrauch</th><th>Heizung/WW</th><th>CO₂</th><th>Vorauszahlung</th><th>Saldo Gas</th><th>Wasser/Strom</th>
    </tr></thead><tbody>${tenantRows}</tbody></table></div>
    <p class="small" style="padding:0 12px 12px">Verbrauchskosten nach Zwischenablesung, Grundkosten Heizung nach Gradtagszahlen (Jahr = 1000 ‰), Grundkosten Warmwasser nach Tagen (§ 9b HeizkostenV). Saldo positiv = Nachzahlung.</p>` : "";

  $("results").innerHTML = `
    <h2>Ergebnis${v.period ? ` ${esc(v.period)}` : ""}</h2>
    ${overview}
    <h3>Rechenwege</h3>
    ${section("1. Gas ohne CO₂-Kosten (Wärmemenge und 30/70-Regel)", gas)}
    ${section("2. CO₂-Kosten (CO₂-Kostenaufteilungsgesetz)", co2)}
    ${section("3. Wasser/Abwasser (Kaltwasser für Warmwasser/Heizung über EG)", water)}
    ${section("4. Strom (Allgemeinstrom über EG, Heizungsstrom abgezogen)", power)}
    ${anyChange ? section("5. Aufteilung bei Mieterwechsel (§ 9b HeizkostenV)", tenants, true) : ""}`;
}
