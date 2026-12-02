// "PDF-Abrechnung" buttons: load the PDF libraries, build the statement and download it.

import { parseDate } from "../lib/dates.js";
import { computeBuilding } from "../model/building.js";
import { splitByTenant } from "../model/tenancy.js";
import { UNITS } from "../model/units.js";
import { readValues, showStatus } from "../ui/dom.js";
import { loadPdfLibs } from "./loader.js";
import { buildStatement } from "./statement.js";

/** Creates and downloads the statement of tenant `index` (1-based) of unit "eg" / "og". */
export async function exportPdf(unit, index) {
  showStatus("PDF wird erstellt …");
  try {
    await loadPdfLibs();
  } catch {
    showStatus("PDF-Bibliothek konnte nicht geladen werden – Internetverbindung prüfen.");
    return;
  }
  const building = computeBuilding(readValues());
  const tenants = splitByTenant(building);
  const tenancy = tenants[unit][index - 1];
  const { doc, missing } = buildStatement(building, tenants, tenancy);

  const year = parseDate(building.values.periodTo)?.getFullYear() || building.values.period || "";
  const who = tenancy.count > 1 ? "_" + String(tenancy.name).trim().replace(/[^0-9A-Za-zÄÖÜäöüß-]+/g, "_") : "";
  doc.save(`Heizkostenabrechnung_${year ? year + "_" : ""}${UNITS[unit].label}${who}.pdf`);
  showStatus(missing ? `PDF als Entwurf erstellt – ${missing} Angabe(n) fehlen noch (rot markiert).` : "PDF erstellt.");
}
