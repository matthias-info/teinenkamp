// Input form: builds the step markup and keeps visibility, radios, hints and formatting in sync.

import { formatDate } from "../lib/dates.js";
import { fmtNum } from "../lib/format.js";
import { ALL_FIELDS, STEPS, isFieldShown, isStepActive } from "../model/steps.js";
import { tenanciesOf } from "../model/tenancy.js";
import { MAX_TENANTS, UNIT_KEYS, hasTenantChange, tenantCount, tenantField } from "../model/units.js";
import { $, readNumber, readValues } from "./dom.js";

/** Help text and, below it, the field's own error message (filled in by the wizard). */
const underHtml = f => `<div class="under">${f.help ? `<div class="help">${f.help}</div>` : ""}<div class="field-error" id="error-${f.id}" role="alert" hidden></div></div>`;

const radioFieldHtml = f => `
      <div class="field wide" data-field="${f.id}">
        <span class="field-label" id="${f.id}-label">${f.label}</span>
        <div class="options" role="radiogroup" aria-labelledby="${f.id}-label">${f.options.map(([value, text]) => `
          <label class="opt"><input type="radio" name="${f.id}-opt" value="${value}"><span>${text}</span></label>`).join("")}
        </div>
        <input type="hidden" id="${f.id}" value="${f.value ?? ""}">
        ${underHtml(f)}
      </div>`;

const CALENDAR_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3V2Zm12 8H5v9h14v-9ZM5 8h14V6H5v2Zm2 4h3v3H7v-3Z"/></svg>';

/** Calendar button plus an invisible native date input that provides the browser's date picker. */
const datePickerHtml = f => `
          <button type="button" class="date-btn" data-date-for="${f.id}" aria-label="Kalender öffnen: ${f.fullLabel ?? f.label}">${CALENDAR_ICON}</button>
          <input type="date" class="date-native" id="${f.id}-picker" tabindex="-1" aria-hidden="true">`;

const inputAttributes = f => {
  if (f.isDate) return 'class="plain date" inputmode="numeric"';
  return f.isText ? 'class="plain"' : 'inputmode="decimal"';
};

const inputFieldHtml = f => `
      <div class="field" data-field="${f.id}">
        <label for="${f.id}">${f.label}</label>
        <div class="input-wrap">
          <input id="${f.id}" ${inputAttributes(f)} value="${f.value ?? ""}" placeholder="${f.example ? "z. B. " + f.example : f.isDate ? "TT.MM.JJJJ" : ""}" autocomplete="off" spellcheck="false" autocorrect="off" enterkeyhint="next">
          ${f.unit ? `<span class="unit">${f.unit}</span>` : ""}${f.isDate ? datePickerHtml(f) : ""}
        </div>
        ${underHtml(f)}
      </div>`;

const fieldHtml = f => (f.options ? radioFieldHtml(f) : inputFieldHtml(f));

const sectionHtml = (section, stepIndex, sectionIndex) => `
      <fieldset data-set="${stepIndex}-${sectionIndex}">
        <legend>${section.legend}</legend>
        ${section.note ? `<p class="note">${section.note}</p>` : ""}
        <div class="pair" data-count="${section.fields.length}">${section.fields.map(fieldHtml).join("")}</div>
        ${section.hasPowerCheck ? '<div class="calc" id="elCheck" aria-live="polite"></div>' : ""}
        ${section.infoId ? `<p class="note tenant-info" id="${section.infoId}" aria-live="polite"></p>` : ""}
      </fieldset>`;

const stepHtml = (step, index) => `
    <section class="step" id="step${index}" hidden>
      <p class="eyebrow">Schritt <span class="step-no">${index + 1}</span> von <span class="step-total"></span></p>
      <h2>${step.title}</h2>
      <p class="intro">${step.intro}</p>
      ${step.sections.map((section, sectionIndex) => sectionHtml(section, index, sectionIndex)).join("")}
    </section>`;

/** Renders all steps and the progress bar. */
export function renderForm() {
  $("inputs").innerHTML = STEPS.map(stepHtml).join("");
  $("stepper").innerHTML = [...STEPS.map(step => step.title), "Ergebnis"].map((title, i) => `<li data-i="${i}"><button type="button" class="txt">${title}<small class="hint"></small></button></li>`).join("");
  $("inputs").removeAttribute("aria-busy");      // the loading skeleton is gone
  $("stepper").removeAttribute("aria-hidden");
}

/** Shows/hides fields, sections and steps that depend on other inputs (tenant change). */
export function applyVisibility() {
  const values = readValues();
  ALL_FIELDS.forEach(field => { $(field.id).closest(".field").hidden = !isFieldShown(field.id, values); });
  STEPS.forEach((step, stepIndex) => step.sections.forEach((section, sectionIndex) => {
    const box = document.querySelector(`[data-set="${stepIndex}-${sectionIndex}"]`);
    if (box) box.hidden = (section.show && !section.show(values)) || !section.fields.some(field => isFieldShown(field.id, values));
  }));
  document.querySelectorAll("#stepper li").forEach((li, i) => { li.hidden = !isStepActive(i, values); });
  renderTenantInfo(values);
}

/** Radio buttons mirror their hidden input, so saving/loading only deals with plain values. */
export function syncRadios() {
  ALL_FIELDS.filter(field => field.options).forEach(field => {
    document.querySelectorAll(`input[name="${field.id}-opt"]`).forEach(radio => { radio.checked = radio.value === $(field.id).value; });
  });
}

/** Hint line below each tenant in the tenant-change step: tenancy period and derived consumption. */
function renderTenantInfo(values) {
  for (const unit of UNIT_KEYS) {
    for (let i = 1; i <= MAX_TENANTS; i++) {
      const box = $(tenantField(unit, i, "Info"));
      if (!box) continue;
      if (!hasTenantChange(values, unit) || i > tenantCount(values, unit)) { box.textContent = ""; continue; }

      const t = tenanciesOf(values, unit)[i - 1];
      const period = t.from && t.to && t.to >= t.from
        ? `${formatDate(t.from)} – ${formatDate(t.to)} (${t.days} Tage)`
        : "Zeitraum noch unvollständig";
      const amount = (x, decimals) => (Number.isFinite(x) ? fmtNum(x, decimals) : "?");
      box.textContent = i === t.count
        ? `Mietzeit ${period}. Verbrauch aus Jahreswert abzüglich Vormieter: Heizung ${amount(t.heat, 0)} kWh, Warmwasser ${amount(t.ww, 3)} m³.`
        : `Mietzeit ${period}.`;
    }
  }
}

/**
 * Fills the period dates from a year entered in "Bezeichnung" (01.01.–31.12.).
 * Only empty fields, placeholders and dates that were themselves derived from the previous
 * year are replaced, so manually adjusted dates are kept. Returns true if a date changed.
 */
let derivedFromYear = null;
export function derivePeriodDates() {
  const year = /^\d{4}$/.test($("period").value.trim()) ? $("period").value.trim() : null;
  if (!year) return false;   // keep the last valid year while the user is still typing
  const previous = derivedFromYear;
  derivedFromYear = year;

  let changed = false;
  for (const [id, dayMonth] of [["periodFrom", "01.01."], ["periodTo", "31.12."]]) {
    const current = $(id).value.trim();
    const isAuto = !current || (previous && current === dayMonth + previous);
    if (isAuto && current !== dayMonth + year) {
      $(id).value = dayMonth + year;
      changed = true;
    }
  }
  return changed;
}


/** Euro inputs are shown with at least two decimals. */
export const EURO_IDS = ALL_FIELDS.filter(field => field.unit?.startsWith("€")).map(field => field.id);

export function formatEuroInput(id) {
  const value = readNumber(id);
  if ($(id).value.trim() && Number.isFinite(value))
    $(id).value = value.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false });
}
