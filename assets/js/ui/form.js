// Formular: Felder erzeugen, ein-/ausblenden, Hinweise
import { fmtDate, isPlaceholder, num, pct } from "../lib/format.js";
import { heatingPower } from "../model/calc.js";
import { MAX_TENANTS, allFields, changed, groups, isActive, isShown, tenantCount } from "../model/fields.js";
import { tenantSegments } from "../model/tenants.js";
import { $, collect, parseNumber } from "./dom.js";

export const fieldHtml = f => f.options ? `
      <div class="field wide" data-field="${f.id}">
        <span class="field-label">${f.label}</span>
        <div class="options" role="radiogroup">${f.options.map(([val, t]) => `
          <label class="opt"><input type="radio" name="${f.id}-opt" value="${val}"> ${t}</label>`).join("")}
        </div>
        <input type="hidden" id="${f.id}" value="${f.value ?? ""}">
        ${f.help ? `<div class="help">${f.help}</div>` : ""}
      </div>` : `
      <div class="field" data-field="${f.id}">
        <label for="${f.id}">${f.label}</label>
        <div class="input-wrap">
          <input id="${f.id}" ${f.text ? 'class="plain"' : 'inputmode="decimal"'} value="${f.value ?? ""}" placeholder="${f.ph ? "z. B. " + f.ph : ""}" autocomplete="off">
          ${f.unit ? `<span class="unit">${f.unit}</span>` : ""}
        </div>
        ${f.help ? `<div class="help">${f.help}</div>` : ""}
      </div>`;

export function renderForm() {
  $("inputs").innerHTML = groups.map((g, gi) => `
    <section class="step" id="step${gi}" hidden>
      <h2>Schritt <span class="step-no">${gi + 1}</span>: ${g.title}</h2>
      <p class="intro">${g.intro}</p>
      ${g.sets.map((s, si) => `
      <fieldset data-set="${gi}-${si}">
        <legend>${s.legend}</legend>
        ${s.note ? `<p class="note">${s.note}</p>` : ""}
        <div class="pair">${s.fields.map(fieldHtml).join("")}</div>
        ${s.check ? '<div class="calc" id="elCheck" aria-live="polite"></div>' : ""}
        ${s.info ? `<p class="note tenant-info" id="${s.info}" aria-live="polite"></p>` : ""}
      </fieldset>`).join("")}
      <div class="errors" id="err${gi}" hidden></div>
    </section>`).join("");
  $("stepper").innerHTML = [...groups.map(g => g.title), "Ergebnis"].map((t, i) => `<li data-i="${i}">${t}</li>`).join("");
}

export function applyVisibility() {
  const v = collect();
  allFields.forEach(f => { $(f.id).closest(".field").hidden = !isShown(f.id, v); });
  groups.forEach((g, gi) => g.sets.forEach((st, si) => {
    const box = document.querySelector(`[data-set="${gi}-${si}"]`);
    if (box) box.hidden = (st.show && !st.show(v)) || !st.fields.some(f => isShown(f.id, v));
  }));
  document.querySelectorAll("#stepper li").forEach((li, i) => { li.hidden = !isActive(i, v); });
  renderTenantInfo(v);
}
// Radio-Buttons spiegeln das versteckte Feld (damit Speichern/Laden unverändert funktioniert)
export function syncRadios() {
  allFields.filter(f => f.options).forEach(f => {
    document.querySelectorAll(`input[name="${f.id}-opt"]`).forEach(rb => { rb.checked = rb.value === $(f.id).value; });
  });
}


// Hinweiszeile je Mieter im Schritt „Mieterwechsel“
export function renderTenantInfo(v) {
  for (const u of ["eg", "og"]) for (let i = 1; i <= MAX_TENANTS; i++) {
    const box = $(`${u}T${i}Info`);
    if (!box) continue;
    if (!changed(v, u) || i > tenantCount(v, u)) { box.textContent = ""; continue; }
    const sg = tenantSegments(v, u)[i - 1];
    const span = sg.from && sg.to && sg.to >= sg.from ? `${fmtDate(sg.from)} – ${fmtDate(sg.to)} (${sg.days} Tage)` : "Zeitraum noch unvollständig";
    box.textContent = i === sg.n
      ? `Mietzeit ${span}. Verbrauch aus Jahreswert abzüglich Vormieter: Heizung ${Number.isFinite(sg.heat) ? num(sg.heat, 0) : "?"} kWh, Warmwasser ${Number.isFinite(sg.ww) ? num(sg.ww, 3) : "?"} m³.`
      : `Mietzeit ${span}.`;
  }
}

export function renderPowerCheck() {
  const box = $("elCheck");
  if (!box) return;
  const v = collect();
  if ([v.electricityTotal, v.heatingElectricity, v.lightShare].some(Number.isNaN) || v.electricityTotal <= 0) {
    box.className = "calc"; box.innerHTML = ""; return;
  }
  const p = heatingPower(v);
  const rows = [
    ["Zähler Allgemeinstrom (gemessen)", `${num(v.electricityTotal, 1)} kWh`],
    [`− Mindestanteil Beleuchtung ${num(v.lightShare, 0)} %`, `${num(v.electricityTotal - p.heatCap, 1)} kWh`],
    ["= Obergrenze Heizungsstrom", `${num(p.heatCap, 1)} kWh`],
    ["Heizungsstrom laut App", `${num(v.heatingElectricity, 1)} kWh`],
    ["Korrekturquote App-Wert", p.heatCorrected ? `<strong>${pct(p.heatFactor)}</strong>` : "keine Korrektur (100 %)"],
    ["Heizungsstrom in der Abrechnung", `<strong>${num(p.heatKwh, 1)} kWh</strong>`],
    ["Beleuchtung (50/50)", `${num(v.electricityTotal - p.heatKwh, 1)} kWh`],
  ].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("");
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

// Platzhalter [ … ] gelb hervorheben
export const markPlaceholder = id => $(id).classList.toggle("ph", isPlaceholder($(id).value));

// Eurobeträge immer mit mindestens zwei Nachkommastellen anzeigen
export const euroIds = allFields.filter(f => f.unit?.startsWith("€")).map(f => f.id);
export function formatEuro(id) {
  const n = parseNumber(id);
  if ($(id).value.trim() && Number.isFinite(n)) $(id).value = n.toLocaleString("de-DE", { minimumFractionDigits:2, maximumFractionDigits:4, useGrouping:false });
}
