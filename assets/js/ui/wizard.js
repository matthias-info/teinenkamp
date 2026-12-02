// Wizard: Schritte, Fehleranzeige, Speichern, Ereignisse
import { esc, fmtDate } from "../lib/format.js";
import { compute } from "../model/calc.js";
import { tenantSegments } from "../model/tenants.js";
import { validate } from "../model/validate.js";
import { RESULT_STEP, allFields, groups, inputIds, isActive, isShown, labelOf, textIds } from "../model/fields.js";
import { exportPdf } from "../pdf/abrechnung.js";
import { $, collect, say } from "./dom.js";
import { applyVisibility, euroIds, formatEuro, markPlaceholder, renderPowerCheck, syncRadios } from "./form.js";
import { render } from "./results.js";

export const storageKey = "eg-og-heizkosten-rechner-v1";
let step = 0;

export function stepErrors(i) {
  const g = groups[i], v = collect();
  const ids = g.fields.map(f => f.id);
  const errs = [];
  if (!isActive(i, v)) return [];
  g.fields.forEach(f => {
    if (f.req && isShown(f.id, v) && $(f.id).value.trim() === "") errs.push([f.id, `${labelOf[f.id]}: bitte einen Wert eintragen.`]);
  });
  if (!errs.length) errs.push(...validate(v).filter(([id]) => ids.includes(id)));
  return errs;
}

export function showStepErrors(i, errs, focus = true) {
  document.querySelectorAll("input.invalid").forEach(x => x.classList.remove("invalid"));
  const box = $("err" + i);
  errs.forEach(([id]) => $(id).classList.add("invalid"));
  box.hidden = !errs.length;
  box.innerHTML = errs.map(([, m]) => `• ${esc(m)}`).join("<br>");
  if (focus && errs.length) $(errs[0][0]).focus();
}

// Sobald Fehler angezeigt werden, bei jeder Eingabe neu prüfen:
// korrigierte Felder verlieren sofort Markierung und Stichpunkt (ohne Fokus zu verschieben).
export function revalidateLive() {
  if (step >= RESULT_STEP) return;
  const box = $("err" + step);
  if (box.hidden && !document.querySelector(`#step${step} input.invalid`)) return;
  showStepErrors(step, stepErrors(step), false);
}


export function firstBadStep() {
  for (let i = 0; i < groups.length; i++) if (stepErrors(i).length) return i;
  return -1;
}

// nächster / vorheriger aktiver Schritt (der Schritt „Mieterwechsel“ entfällt ohne Wechsel)
export const nextActive = (n, dir) => { let i = n + dir; const v = collect(); while (i > 0 && i < RESULT_STEP && !isActive(i, v)) i += dir; return Math.max(0, i); };

export function go(n) {
  step = n;
  applyVisibility();
  const v = collect();
  let no = 0;
  groups.forEach((_, i) => {
    $("step" + i).hidden = i !== n;
    if (isActive(i, v)) $("step" + i).querySelector(".step-no").textContent = ++no;
  });
  $("inputs").hidden = n === RESULT_STEP;
  $("results").hidden = n !== RESULT_STEP;
  document.querySelectorAll("#stepper li").forEach((li, i) => {
    li.className = i < n ? "done" : i === n ? (n === RESULT_STEP ? "finished" : "current") : "";
    if (i === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
  if (n === RESULT_STEP) {
    const bad = firstBadStep();
    if (bad >= 0) { go(bad); showStepErrors(bad, stepErrors(bad)); return; }
    render(compute(collect()));
  }
  const segsAll = n === RESULT_STEP ? [...tenantSegments(v, "eg"), ...tenantSegments(v, "og")] : [];
  const pdfButtons = segsAll.map(sg => {
    const U = sg.u.toUpperCase();
    const who = sg.n > 1 ? ` – ${esc(sg.name)} (${fmtDate(sg.from)} – ${fmtDate(sg.to)})` : "";
    return `<button data-pdf="${sg.u}:${sg.i}">PDF-Abrechnung ${U}${who}</button>`;
  }).join("");
  const last = n === RESULT_STEP;
  $("nav").innerHTML = `
    ${n > 0 ? '<button id="back">← Zurück</button>' : ""}
    <span class="spacer"></span>
    ${last ? `<button id="print">Drucken</button><button class="primary" id="save">Werte speichern</button><div class="extra pdfs">${pdfButtons}</div><div class="extra"><button class="link" id="reset">Neu beginnen</button><button class="link" id="clear">Gespeicherte Werte löschen</button></div>`
           : `<button class="primary" id="next">${nextActive(n, 1) >= RESULT_STEP ? "Ergebnis berechnen" : "Weiter →"}</button>`}`;
  if ($("back")) $("back").onclick = () => go(nextActive(n, -1));
  document.querySelectorAll("#nav [data-pdf]").forEach(b => b.onclick = () => {
    const [u, i] = b.dataset.pdf.split(":");
    exportPdf(u, +i);
  });
  if ($("next")) $("next").onclick = next;
  if ($("save")) $("save").onclick = saveValues;
  if ($("print")) $("print").onclick = () => window.print();
  if ($("clear")) $("clear").onclick = () => { localStorage.removeItem(storageKey); say("Gespeicherte Werte gelöscht."); };
  if ($("reset")) $("reset").onclick = () => {
    if (!confirm("Alle Eingaben zurücksetzen und neu beginnen?")) return;
    allFields.forEach(f => $(f.id).value = f.value ?? "");
    textIds.forEach(markPlaceholder);
    syncRadios();
    go(0);
  };
  window.scrollTo({ top:0, behavior:"smooth" });
}

export function next() {
  const errs = stepErrors(step);
  showStepErrors(step, errs);
  if (errs.length) return;
  saveValues(true);
  go(nextActive(step, 1));
}

export function saveValues(silent) {
  localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(inputIds.map(id => [id, $(id).value]))));
  if (silent !== true) say("Lokal im Browser gespeichert.");
}
export function loadValues() {
  const saved = localStorage.getItem(storageKey);
  if (!saved) return;
  try {
    const d = JSON.parse(saved);
    inputIds.forEach(id => { if (id in d) $(id).value = d[id]; });
    say("Gespeicherte Werte geladen.");
  } catch { localStorage.removeItem(storageKey); }
}

export function init() {
  document.querySelectorAll("#stepper li").forEach(li => li.addEventListener("click", () => {
    const i = +li.dataset.i;
    if (i < step && isActive(i, collect())) go(i);
  }));
  inputIds.forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter" && step < RESULT_STEP) next(); }));
  inputIds.forEach(id => $(id).addEventListener("input", () => { markPlaceholder(id); applyVisibility(); revalidateLive(); }));
  // Radio-Buttons schreiben in das versteckte Feld
  allFields.filter(f => f.options).forEach(f => {
    document.querySelectorAll(`input[name="${f.id}-opt"]`).forEach(rb => rb.addEventListener("change", () => {
      $(f.id).value = rb.value;
      $(f.id).dispatchEvent(new Event("input"));
    }));
  });
  // "change" feuert auch nach formatEuro – dann ebenfalls neu prüfen
  inputIds.forEach(id => $(id).addEventListener("change", revalidateLive));
  ["electricityTotal", "heatingElectricity", "lightShare"].forEach(id => $(id).addEventListener("input", renderPowerCheck));
  euroIds.forEach(id => $(id).addEventListener("change", () => formatEuro(id)));

  loadValues();
  euroIds.forEach(formatEuro);
  textIds.forEach(markPlaceholder);
  syncRadios();
  renderPowerCheck();
  go(0);
}
