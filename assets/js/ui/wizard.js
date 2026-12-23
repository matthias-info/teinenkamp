// Step-by-step wizard: navigation, error display, result step and event wiring.

import { formatDate } from "../lib/dates.js";
import { escapeHtml } from "../lib/format.js";
import { parseNumberInput } from "../lib/numbers.js";
import { computeBuilding } from "../model/building.js";
import { ALL_FIELDS, INPUT_IDS, LABELS, RESULT_STEP, STEPS, TEXT_IDS, isFieldShown, isStepActive } from "../model/steps.js";
import { tenanciesOf } from "../model/tenancy.js";
import { UNITS } from "../model/units.js";
import { validate } from "../model/validate.js";
import { initAddressAutocomplete } from "./address-autocomplete.js";
import { initDateInputs, monthsBetween } from "./date-input.js";
import { $, readValues, showStatus } from "./dom.js";
import { EURO_IDS, applyVisibility, derivePeriodDates, formatEuroInput, syncRadios } from "./form.js";
import { confirmDialog } from "./confirm.js";
import { renderPowerCheck } from "./power-check.js";
import { renderResults } from "./results.js";
import { clearValues, exportValuesToFile, loadValues, readValuesFile, saveValues } from "./storage.js";

let step = 0;

// ---------- Errors ----------

/**
 * Errors of one step: empty required fields, plus the plausibility checks for fields that have a value
 * (so a wrong entry is reported at once, not only after everything else is filled in).
 */
export function stepErrors(index) {
  const values = readValues();
  if (!isStepActive(index, values)) return [];
  const fields = STEPS[index].fields;
  const empty = fields
    .filter(f => f.required && isFieldShown(f.id, values) && $(f.id).value.trim() === "")
    .map(f => [f.id, `${LABELS[f.id]}: bitte einen Wert eintragen.`]);
  const ids = fields.map(f => f.id);
  const wrong = validate(values).filter(([id]) => ids.includes(id) && $(id).value.trim() !== "");
  return [...empty, ...wrong];
}

let listsEmpty = false;   // true once "Weiter" listed the empty required fields too

/** Each message sits below its own field: red frame plus the text under the input. */
function showStepErrors(index, errors, { focus = true } = {}) {
  listsEmpty = errors.some(([id]) => $(id).value.trim() === "");
  document.querySelectorAll("input.invalid").forEach(input => { input.classList.remove("invalid"); input.removeAttribute("aria-invalid"); input.removeAttribute("aria-describedby"); });
  document.querySelectorAll(".field-error").forEach(box => { box.hidden = true; box.textContent = ""; });
  for (const [id, message] of errors) {
    const box = $("error-" + id);
    if (!box || !box.hidden) continue;   // one message per field
    const label = LABELS[id] ? `${LABELS[id]}: ` : "";
    box.textContent = message.startsWith(label) ? capitalize(message.slice(label.length)) : message;   // the label is right above
    box.hidden = false;
    $(id).classList.add("invalid");
    $(id).setAttribute("aria-invalid", "true");
    $(id).setAttribute("aria-describedby", box.id);
  }
  if (focus && errors.length) focusField(errors[0][0]);
}

const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);

/** Does the current step show error messages? */
const showsErrors = () => !!document.querySelector(`#step${step} .field-error:not([hidden])`);

/**
 * Once errors are shown, every input re-checks the step: corrected fields lose their
 * highlight and bullet immediately, without moving the focus.
 */
function revalidateLive() {
  if (step >= RESULT_STEP) return;
  if (!showsErrors()) return;
  const errors = stepErrors(step);
  // Empty fields only stay listed if "Weiter" listed them; otherwise just the wrong entries
  showStepErrors(step, listsEmpty ? errors : errors.filter(([id]) => $(id).value.trim() !== ""), { focus: false });
}

/**
 * A wrong value is reported once typing pauses or the field is left, e.g. an intermediate meter smaller
 * than the sum of the hot-water meters. Empty required fields are not reported yet; that happens on "Weiter".
 */
function flagFilledFieldErrors() {
  if (step >= RESULT_STEP || showsErrors()) return;
  // An IBAN that is still being typed is not wrong yet; it is checked when the field is left
  const wrong = stepErrors(step).filter(([id]) => $(id).value.trim() !== "" && !(id === "landlordIban" && document.activeElement === $(id)));
  if (wrong.length) showStepErrors(step, wrong, { focus: false });
}

function firstStepWithErrors() {
  for (let i = 0; i < STEPS.length; i++) if (stepErrors(i).length) return i;
  return -1;
}

// ---------- Navigation ----------

/** Next / previous active step in direction `dir` (the tenant-change step is skipped when unused). */
export function nextActiveStep(from, dir) {
  const values = readValues();
  let i = from + dir;
  while (i > 0 && i < RESULT_STEP && !isStepActive(i, values)) i += dir;
  return Math.max(0, i);
}

function updateStepper(n, values) {
  $("inputs").hidden = n === RESULT_STEP;
  $("results").hidden = n !== RESULT_STEP;
  STEPS.forEach((_, i) => { $("step" + i).hidden = i !== n; });
  renderStepStates(n, values);
}

// ---------- Step status (menu, progress bar) ----------

/** A step counts as started once one of its fields differs from the default. */
function started(index) {
  return STEPS[index].fields.some(f => $(f.id).value !== (f.value ?? ""));
}

/** Open placeholders, missing required fields and invalid entries of one step (all can occur together). */
function stepIssues(index, values) {
  const fields = STEPS[index].fields.filter(f => isFieldShown(f.id, values));
  const missing = fields.filter(f => f.required && $(f.id).value.trim() === "").length;
  const errors = stepErrors(index);
  return { missing, invalid: errors.filter(([id]) => $(id).value.trim() !== "") };
}

/** "2 Pflichtfelder offen" */
function openHint(missing) {
  return missing === 1 ? "1 Pflichtfeld offen" : `${missing} Pflichtfelder offen`;
}

/**
 * Status of every step shown in the menu:
 * "error" (implausible entries, red), "warn" (required fields open, yellow),
 * "complete" (started and nothing open, green) or "ok" (untouched steps stay neutral).
 * "Started" is derived from the data (a value differs from its default), so it survives a reload.
 */
function stepStatuses(n, values) {
  const none = { level: "ok", hint: "", title: "" };
  const issues = STEPS.map((_, i) => stepIssues(i, values));
  const statuses = STEPS.map((_, i) => {
    if (!started(i) || !isStepActive(i, values)) return none;
    const { missing, invalid } = issues[i];
    // The step being edited is not flagged for invalid entries; they are reported when leaving it
    if (invalid.length && i !== n) {
      return { level: "error", hint: invalid.length === 1 ? "1 Angabe prüfen" : `${invalid.length} Angaben prüfen`, title: invalid.map(([, message]) => message).join("\n") };
    }
    if (missing) return { level: "warn", hint: openHint(missing), title: "" };
    return invalid.length || i === n ? none : { level: "complete", hint: "", title: "" };
  });
  // The result: missing required fields prevent the calculation
  const active = i => i < RESULT_STEP && isStepActive(i, values);
  const missing = STEPS.reduce((sum, _, i) => sum + (active(i) ? issues[i].missing : 0), 0);
  const invalid = STEPS.some((_, i) => active(i) && issues[i].invalid.length);
  const resultReached = STEPS.some((_, i) => i < RESULT_STEP && started(i));   // something was entered
  statuses.push(!resultReached ? none
    : missing || invalid ? { level: invalid && !missing ? "error" : "warn", hint: "Berechnung nicht möglich", title: "Pflichtangaben fehlen oder sind ungültig" }
    : RESULT_STEP !== n ? { level: "complete", hint: "", title: "" } : none);
  return statuses;
}

/** Re-renders the state of all steps in the side menu, the progress bar and the phone step list. */
function renderStepStates(n, values) {
  const statuses = stepStatuses(n, values);
  document.querySelectorAll("#stepper li").forEach((li, i) => {
    const state = i === n ? (n === RESULT_STEP ? "finished" : "current") : "reached";
    const { level, hint, title } = statuses[i];
    li.className = level === "ok" ? state : `${state} ${level}`;
    li.title = title || hint;
    li.querySelector(".hint").textContent = hint;
    const button = li.querySelector("button");
    if (i === n) button.setAttribute("aria-current", "step"); else button.removeAttribute("aria-current");
  });
  renderStepMenu(n, values, statuses);
}

/** Phones: label of the current step plus the full list of steps behind it. */
function renderStepMenu(n, values, statuses) {
  const titles = [...STEPS.map(s => s.title), "Ergebnis"];
  const total = STEPS.filter((_, i) => isStepActive(i, values)).length + 1;   // the result counts as the last step
  let position = 0, current = 0;
  $("step-menu").innerHTML = titles.map((title, i) => {
    if (!isStepActive(i, values)) return "";
    position++;
    if (i === n) current = position;
    const state = i === n ? "current" : "reached";
    const { level, hint, title: tip } = statuses[i];
    const mark = level === "warn" || level === "error" ? "!" : level === "complete" ? "✓" : position;
    return `<li><button type="button" class="${state} ${level}" data-i="${i}"${state === "locked" ? " disabled" : ""}${tip ? ` title="${escapeHtml(tip)}"` : ""}>`
      + `<span class="no">${mark}</span><span class="txt">${escapeHtml(title)}${hint ? `<small>${escapeHtml(hint)}</small>` : ""}</span></button></li>`;
  }).join("");
  $("step-toggle-label").textContent = `Schritt ${current} von ${total} · ${titles[n]}`;
  // "Schritt n von N" in the step cards counts only the active steps
  let number = 0;
  STEPS.forEach((_, i) => {
    if (isStepActive(i, values)) $("step" + i).querySelector(".step-no").textContent = ++number;
    $("step" + i).querySelector(".step-total").textContent = total;
  });
}

let statusTimer;
/** Keeps the step states live while typing (placeholder filled in, required entry cleared, ...). */
function scheduleStatusRefresh() {
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => renderStepStates(step, readValues()), 200);
}

function closeStepMenu() {
  $("step-menu").hidden = true;
  $("step-toggle").setAttribute("aria-expanded", "false");
}

/** Menu and step list: any step can be opened; missing entries only prevent the calculation. */
function navigateTo(target) {
  closeStepMenu();
  if (!isStepActive(target, readValues()) || target === step) return;
  saveValues({ silent: true });
  go(target);
}

/** One PDF button per tenancy (EG and OG, or every tenant after a change). */
function pdfButtonsHtml(values) {
  return [...tenanciesOf(values, "eg"), ...tenanciesOf(values, "og")].map(t => {
    const who = t.count > 1 ? ` – ${escapeHtml(t.name)} (${formatDate(t.from)} – ${formatDate(t.to)})` : "";
    return `<button data-pdf="${t.unit}:${t.index}">PDF-Abrechnung ${UNITS[t.unit].label}${who}</button>`;
  }).join("");
}

function renderNav(n, values) {
  const isResult = n === RESULT_STEP;
  // Without a calculation (required entries missing) there is nothing to print or export
  const calculable = isResult && !STEPS.some((_, i) => stepErrors(i).length);
  const resultButtons = calculable ? `<button id="print">Drucken</button><div class="extra pdfs">${pdfButtonsHtml(values)}</div>` : "";
  const nextButton = `<button class="primary" id="next">${nextActiveStep(n, 1) >= RESULT_STEP ? "Ergebnis berechnen" : "Weiter →"}</button>`;

  $("nav").classList.toggle("is-result", isResult);   // result page: bar scrolls with the content
  $("nav").innerHTML = `
    ${n > 0 ? '<button id="back">← Zurück</button>' : ""}
    <span class="spacer"></span>
    ${isResult ? resultButtons : nextButton}`;

  const on = (id, handler) => { if ($(id)) $(id).onclick = handler; };
  on("back", () => go(nextActiveStep(n, -1)));
  document.querySelectorAll("#nav [data-pdf]").forEach(button => {
    button.onclick = async () => {
      const [unit, index] = button.dataset.pdf.split(":");
      showStatus("PDF wird erstellt …");
      // The PDF code (and jsPDF) is only loaded when it is needed
      const { exportPdf } = await import("../pdf/export.js");
      exportPdf(unit, +index);
    };
  });
  on("next", next);
  on("print", () => window.print());
}

async function resetAll() {
  const confirmed = await confirmDialog({
    title: "Neu beginnen?", message: "Alle Eingaben werden gelöscht, auch die im Browser gespeicherten. Das lässt sich nicht rückgängig machen. Zum Aufheben vorher „Als Datei sichern“.",
    confirmLabel: "Zurücksetzen", danger: true,
  });
  if (!confirmed) return;
  ALL_FIELDS.forEach(field => { $(field.id).value = field.value ?? ""; });
  syncRadios();
  clearValues();   // also drop the copy kept in the browser, otherwise a reload would bring it back
  go(0);
}

/** Result page while required entries are missing: no calculation, just what is needed. */
function renderMissing(missing) {
  const titles = STEPS.map(step => step.title);
  const rows = missing.map(m => `<li><a href="#${m.id}" class="err-link" data-step="${m.step}" data-focus="${m.id}"><b>${escapeHtml(titles[m.step])}:</b> ${escapeHtml(m.message)}</a></li>`).join("");
  $("results").innerHTML = `
    <h2>Ergebnis</h2>
    <div class="errors missing" role="alert">
      <p><b>Die Abrechnung kann noch nicht berechnet werden.</b> Es fehlen ${missing.length === 1 ? "eine Angabe" : `${missing.length} Angaben`}:</p>
      <ul>${rows}</ul>
    </div>`;
}

/** Shows step n. The result step first checks all steps and jumps to the first one with errors. */
export function go(n) {
  step = n;
  applyVisibility();
  const values = readValues();
  updateStepper(n, values);
  // Wrong values already in the step (loaded data, edited earlier) are marked on arrival, not only after the next edit
  if (n < RESULT_STEP) showStepErrors(n, stepErrors(n).filter(([id]) => $(id).value.trim() !== ""), { focus: false });
  if (n === RESULT_STEP) {
    const missing = STEPS.flatMap((_, i) => stepErrors(i).map(([id, message]) => ({ step: i, id, message })));
    if (missing.length) renderMissing(missing);
    else renderResults(computeBuilding(readValues()));
  }
  renderNav(n, values);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export function next() {
  const errors = stepErrors(step);
  showStepErrors(step, errors);
  if (errors.length) return;
  saveValues({ silent: true });
  go(nextActiveStep(step, 1));
}

// ---------- Convenience ----------

/** The billing months follow the period dates, so the duration never contradicts them. */
function syncBillingMonths() {
  const months = monthsBetween($("periodFrom").value, $("periodTo").value);
  if (months && parseNumberInput($("billingMonths").value) !== months) $("billingMonths").value = String(months);
}

/** Inputs are saved shortly after typing stops (in addition to "Weiter" and "Werte speichern"). */
let autosaveTimer;
function autosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => saveValues({ silent: true }), 400);
}

/** Clicking an error message focuses its field (radio groups: the first option). */
/** Number fields accept only digits, decimal separators, a minus sign and spaces; the caret stays in place. */
function keepNumeric(input) {
  const cleaned = input.value.replace(/[^0-9.,\-\s]/g, "");
  if (cleaned === input.value) return;
  const caret = input.selectionStart - (input.value.length - cleaned.length);
  input.value = cleaned;
  input.setSelectionRange(Math.max(caret, 0), Math.max(caret, 0));
}

/** IBAN as typed or pasted: capital letters, groups of four ("DE89 3704 0044 0532 0130 00"); the caret stays put. */
export function formatIban(text) {
  return text.replace(/[^0-9a-z]/gi, "").toUpperCase().slice(0, 34).replace(/(.{4})(?=.)/g, "$1 ");
}

function keepIbanFormat(input) {
  const caret = input.selectionStart ?? input.value.length;
  const significant = input.value.slice(0, caret).replace(/[^0-9a-z]/gi, "").length;   // characters before the caret
  const formatted = formatIban(input.value);
  if (formatted === input.value) return;
  input.value = formatted;
  let position = 0, seen = 0;
  while (position < formatted.length && seen < significant) if (formatted[position++] !== " ") seen++;
  input.setSelectionRange(position, position);
}

function focusField(id) {
  const input = $(id);
  const target = input.type === "hidden" ? document.querySelector(`input[name="${id}-opt"]`) : input;
  target?.scrollIntoView({ block: "center", behavior: "smooth" });
  target?.focus({ preventScroll: true });
}

// ---------- Start ----------

export function initWizard() {
  document.querySelectorAll("#stepper li").forEach(li => li.addEventListener("click", () => navigateTo(+li.dataset.i)));
  $("step-menu").addEventListener("click", event => {
    const button = event.target.closest("button[data-i]");
    if (button) navigateTo(+button.dataset.i);
  });
  document.addEventListener("input", scheduleStatusRefresh);
  document.addEventListener("change", scheduleStatusRefresh);

  // Data actions live in the side menu, so values can be saved at any step
  $("act-export").addEventListener("click", () => { exportValuesToFile(); closeStepMenu(); });
  $("act-import").addEventListener("click", () => { closeStepMenu(); $("import-file").click(); });
  $("import-file").addEventListener("change", async event => {
    const file = event.target.files[0];
    event.target.value = "";   // allows choosing the same file again later
    if (file) await importFromFile(file);
  });
  $("act-reset").addEventListener("click", () => { closeStepMenu(); resetAll(); });
  $("step-toggle").addEventListener("click", () => {
    const open = $("step-menu").hidden;
    $("step-menu").hidden = !open;
    $("step-toggle").setAttribute("aria-expanded", String(open));
  });

  // The year in "Bezeichnung" pre-fills the period dates, and the dates set the duration
  // (registered before the generic handlers below, so re-validation sees the new values).
  $("period").addEventListener("input", () => {
    derivePeriodDates();
    syncBillingMonths();
  });
  ["periodFrom", "periodTo"].forEach(id => $(id).addEventListener("input", syncBillingMonths));
  initDateInputs();
  initAddressAutocomplete(["propertyAddress", "landlordAddress"]);
  document.addEventListener("click", event => {
    const link = event.target.closest("[data-focus]");
    if (!link) return;
    event.preventDefault();
    if (link.dataset.step !== undefined) go(+link.dataset.step);
    focusField(link.dataset.focus);
  });
  for (const id of INPUT_IDS) {
    $(id).addEventListener("keydown", event => { if (event.key === "Enter" && step < RESULT_STEP) next(); });
    if (!TEXT_IDS.has(id)) $(id).addEventListener("input", () => keepNumeric($(id)));
    if (id === "landlordIban") $(id).addEventListener("input", () => keepIbanFormat($(id)));   // before the handler below
    $(id).addEventListener("input", () => { applyVisibility(); revalidateLive(); autosave(); });
  }
  // Radio buttons write into their hidden input and trigger the same input handling.
  ALL_FIELDS.filter(field => field.options).forEach(field => {
    document.querySelectorAll(`input[name="${field.id}-opt"]`).forEach(radio => radio.addEventListener("change", () => {
      $(field.id).value = radio.value;
      $(field.id).dispatchEvent(new Event("input"));
    }));
  });
  // "change" also fires after formatEuroInput, so re-check there as well.
  INPUT_IDS.forEach(id => $(id).addEventListener("change", () => { revalidateLive(); flagFilledFieldErrors(); }));
  // Also shortly after typing stops, without leaving the field (not on every keystroke: "5" on the way to "65")
  let flagTimer;
  INPUT_IDS.forEach(id => $(id).addEventListener("input", () => { clearTimeout(flagTimer); flagTimer = setTimeout(flagFilledFieldErrors, 600); }));
  ["electricityTotal", "heatingElectricity", "lightShare"].forEach(id => $(id).addEventListener("input", renderPowerCheck));
  EURO_IDS.forEach(id => $(id).addEventListener("change", () => formatEuroInput(id)));

  loadValues();
  refreshAfterLoad();
  go(0);
}

/** Brings derived and formatted state in line with freshly loaded input values. */
function refreshAfterLoad() {
  derivePeriodDates();
  syncBillingMonths();
  EURO_IDS.forEach(formatEuroInput);
  syncRadios();
  renderPowerCheck();
}

async function importFromFile(file) {
  let values;
  try {
    values = await readValuesFile(file);
  } catch (error) {
    showStatus(error.message);
    return;
  }
  const confirmed = await confirmDialog({
    title: "Eingaben aus Datei laden?", message: `Die aktuellen Eingaben werden durch den Inhalt von „${file.name}“ ersetzt.`,
    confirmLabel: "Laden",
  });
  if (!confirmed) return;
  Object.entries(values).forEach(([id, value]) => { $(id).value = value; });
  refreshAfterLoad();
  saveValues({ silent: true });
  go(0);
  showStatus("Eingaben aus Datei geladen.");
}
