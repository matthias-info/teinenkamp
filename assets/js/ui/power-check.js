// Live plausibility box for the heating electricity in the "Strom" step.

import { fmtNum, fmtPct } from "../lib/format.js";
import { limitHeatingPower } from "../model/building.js";
import { $, readValues } from "./dom.js";

export function renderPowerCheck() {
  const box = $("elCheck");
  if (!box) return;
  const v = readValues();
  if ([v.electricityTotal, v.heatingElectricity, v.lightShare].some(Number.isNaN) || v.electricityTotal <= 0) {
    box.className = "calc";
    box.innerHTML = "";
    return;
  }

  const p = limitHeatingPower(v);
  const rows = [
    ["Zähler Allgemeinstrom (gemessen)", `${fmtNum(v.electricityTotal, 1)} kWh`],
    [`− Mindestanteil Beleuchtung ${fmtNum(v.lightShare, 0)} %`, `${fmtNum(v.electricityTotal - p.heatCap, 1)} kWh`],
    ["= Obergrenze Heizungsstrom", `${fmtNum(p.heatCap, 1)} kWh`],
    ["Heizungsstrom laut App", `${fmtNum(v.heatingElectricity, 1)} kWh`],
    ["Korrekturquote App-Wert", p.heatCorrected ? `<strong>${fmtPct(p.heatFactor)}</strong>` : "keine Korrektur (100 %)"],
    ["Heizungsstrom in der Abrechnung", `<strong>${fmtNum(p.heatKwh, 1)} kWh</strong>`],
    ["Beleuchtung (50/50)", `${fmtNum(v.electricityTotal - p.heatKwh, 1)} kWh`],
  ].map(([label, value]) => `<tr><td>${label}</td><td>${value}</td></tr>`).join("");

  box.className = p.heatCorrected ? "calc warn" : "calc";
  box.innerHTML = `
    <h3>${p.heatCorrected ? "<strong>App-Wert liegt über dem Zähler – wird korrigiert</strong>" : "Plausibilitätsprüfung Heizungsstrom"}</h3>
    <table><tbody>${rows}</tbody></table>
    <p class="note">Herleitung des Standardwerts 10 %: Beleuchtung sind 4 Lampen und die Hausbeleuchtung, alles über Bewegungsmelder.
    LED-Lampen (ca. 8–10 W) mit wenigen Minuten Einschaltzeit pro Tag kommen auf rund 5–8 kWh im Jahr, der Standby
    der Bewegungsmelder (ca. 0,1–0,3 W je Melder) auf rund 5–10 kWh. Zusammen etwa 10–18 kWh, das sind bei rund
    190 kWh Jahresverbrauch ca. 10 %. Die App misst den Heizungsstrom nicht, sondern schätzt ihn aus Leistungsdaten;
    der geeichte Zähler hat Vorrang. Liegt der App-Wert über der Obergrenze, wird er auf die Obergrenze gekürzt
    (Korrekturquote = Obergrenze ÷ App-Wert), sonst unverändert übernommen.</p>`;
}
