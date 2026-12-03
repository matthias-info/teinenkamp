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
  const kwh = (value, digits = 1) => `${fmtNum(value, digits)} kWh`;
  const light = v.electricityTotal - p.heatKwh;
  const rows = [
    ["Zähler Allgemeinstrom", kwh(v.electricityTotal)],
    [`Mindestanteil Beleuchtung (${fmtNum(v.lightShare, 0)} %)`, kwh(v.electricityTotal - p.heatCap)],
    ["Obergrenze Heizungsstrom", kwh(p.heatCap)],
    ["Heizungsstrom laut App", kwh(v.heatingElectricity)],
    ["Heizungsstrom in der Abrechnung", kwh(p.heatKwh)],
    ["Beleuchtung (Rest, 50/50)", kwh(light)],
  ].map(([label, value]) => `<tr><td>${label}</td><td>${value}</td></tr>`).join("");

  const summary = p.heatCorrected
    ? `Der App-Wert (${kwh(v.heatingElectricity)}) liegt über der Obergrenze von ${kwh(p.heatCap)}. Abgerechnet werden ${kwh(p.heatKwh)} (${fmtPct(p.heatFactor)} des App-Werts).`
    : `Heizungsstrom ${kwh(p.heatKwh)}, Beleuchtung ${kwh(light)}. Der App-Wert liegt im Rahmen des Zählers.`;

  box.className = p.heatCorrected ? "calc corrected" : "calc";
  box.innerHTML = `
    <p class="summary">${summary}</p>
    <details>
      <summary>Berechnung ansehen</summary>
      <table><tbody>${rows}</tbody></table>
      <p class="note">Die App schätzt den Heizungsstrom aus Leistungsdaten, der geeichte Zähler hat Vorrang. Von dessen Wert bleibt
      mindestens der Anteil für die Beleuchtung (Standard 10 %: wenige LED-Lampen und Bewegungsmelder, rund 10–18 kWh im Jahr).
      Liegt der App-Wert über dem Rest, wird er auf diese Obergrenze gekürzt, sonst unverändert übernommen.</p>
    </details>`;
}
