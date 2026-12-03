// Wizard definition: steps → sections → fields. Pure data plus lookups, no DOM access.
//
// Field properties:
//   id         input id (also the storage key)
//   label      short label next to the input; fullLabel is used in error messages
//   unit       unit shown inside the input; example is shown as placeholder ("z. B. …")
//   value      default value; isText keeps the raw string instead of parsing a number
//   isDate     text field holding "DD.MM.YYYY", gets a calendar button and lenient input
//   required   must not be empty while visible
//   options    renders radio buttons that write into a hidden input
//   show(v)    visibility predicate (sections and steps have show / when as well)

import { MAX_TENANTS, hasTenantChange, tenantCount, tenantField } from "./units.js";

const ORDINALS = ["", "1. Mieter", "2. Mieter", "3. Mieter"];

/** Sections of the tenant-change step for one unit: tenant count, then one section per tenant. */
function tenantSections(unit) {
  const UNIT = unit.toUpperCase();
  const sections = [{
    legend: `${UNIT}: Anzahl Mieter im Abrechnungszeitraum`,
    show: v => hasTenantChange(v, unit),
    fields: [
      { id: unit + "Count", label: "Anzahl Mieter", fullLabel: `Anzahl Mieter ${UNIT}`, isText: true, value: "2",
        options: [["2", "2 Mieter (ein Wechsel)"], ["3", "3 Mieter (zwei Wechsel)"]],
        help: "Leerstand zwischen zwei Mietern als eigenen „Mieter“ mit dem Namen „Leerstand (Vermieter)“ erfassen." },
    ],
  }];

  for (let i = 1; i <= MAX_TENANTS; i++) {
    const id = key => tenantField(unit, i, key);
    const isPresent = v => hasTenantChange(v, unit) && i <= tenantCount(v, unit);
    const movesOut = v => hasTenantChange(v, unit) && i < tenantCount(v, unit);   // every tenant but the last
    const who = `${UNIT}, ${ORDINALS[i]}`;
    sections.push({
      legend: `${UNIT} – ${ORDINALS[i]}`,
      show: isPresent,
      infoId: id("Info"),
      fields: [
        { id: id("Name"), label: "Name", fullLabel: `${who}: Name`, isText: true, required: true, show: isPresent },
        { id: id("Out"), label: "Auszug am", fullLabel: `${who}: Auszugsdatum`, isText: true, isDate: true, example: "30.06.2026", required: true, show: movesOut,
          help: "Letzter Tag der Mietzeit (TT.MM.JJJJ). Der nächste Mieter zieht am Folgetag ein." },
        { id: id("Heat"), label: "Wärme Heizung bis Auszug", fullLabel: `${who}: Wärme Heizung`, unit: "kWh", example: "3100", required: true, show: movesOut,
          help: i === 1 ? "Zwischenablesung: Verbrauch vom Beginn des Zeitraums bis zum Auszug." : "Zwischenablesung: Verbrauch vom Einzug bis zum Auszug." },
        { id: id("Ww"), label: "Warmwasser bis Auszug", fullLabel: `${who}: Warmwasser`, unit: "m³", example: "14", required: true, show: movesOut },
        { id: id("Prepay"), label: "Gas-Vorauszahlungen", fullLabel: `${who}: Gas-Vorauszahlungen`, unit: "€", example: "450,00", show: isPresent,
          help: "Summe der Abschläge dieses Mieters an den Vermieter." },
      ],
    });
  }
  return sections;
}

const withoutChange = unit => v => !hasTenantChange(v, unit);

export const STEPS = [
  { title: "Abrechnungszeitraum", intro: "Für welchen Zeitraum wird abgerechnet, und gab es in dieser Zeit einen Mieterwechsel?",
    sections: [
      { legend: "Zeitraum", note: "Die Dauer folgt aus Beginn und Ende und wird für die CO₂-Stufe auf 12 Monate hochgerechnet. Beginn und Ende im Format TT.MM.JJJJ – bei einem Mieterwechsel erforderlich.", fields: [
        { id: "period", label: "Bezeichnung", isText: true, example: "2026", help: "Ein Jahr (z. B. 2025) füllt Beginn und Ende automatisch aus; beides bleibt änderbar." },
        { id: "billingMonths", label: "Dauer", unit: "Monate", value: "12", required: true },
        { id: "periodFrom", label: "Beginn", fullLabel: "Beginn des Abrechnungszeitraums", isText: true, isDate: true, required: true },
        { id: "periodTo", label: "Ende", fullLabel: "Ende des Abrechnungszeitraums", isText: true, isDate: true, required: true },
      ] },
      { legend: "Mieterwechsel", fields: [
        { id: "changeMode", label: "Gab es im Abrechnungszeitraum einen Mieterwechsel (Ein- oder Auszug)?", fullLabel: "Mieterwechsel", isText: true, value: "none",
          options: [["none", "Nein – beide Parteien waren den ganzen Abrechnungszeitraum da"], ["eg", "Ja, im EG"], ["og", "Ja, im OG"], ["both", "Ja, im EG und im OG"]],
          help: "Abgerechnet wird trotzdem erst nach Ende des Abrechnungszeitraums – dann für jeden Mieter getrennt." },
      ] },
    ] },
  { title: "Wohnungen", intro: "Das Haus, die Mieter und die Wohnflächen der beiden Wohnungen.",
    sections: [
      { legend: "Gebäude", fields: [
        { id: "propertyAddress", label: "Anschrift des Hauses", isText: true, example: "Musterstraße 1, 12345 Musterstadt", required: true, help: "Adressvorschläge ab 4 Zeichen aus OpenStreetMap (Photon). Dafür wird der getippte Text an photon.komoot.io gesendet; die Eingabe von Hand geht immer." },
      ] },
      { legend: "Mieter", note: "Bei einem Mieterwechsel werden die Namen im Schritt „Mieterwechsel“ erfasst.", fields: [
        { id: "tenantEg", label: "Mieter EG", fullLabel: "Name Mieter EG", isText: true, example: "Erika Mustermann", required: true, show: withoutChange("eg") },
        { id: "tenantOg", label: "Mieter OG", fullLabel: "Name Mieter OG", isText: true, example: "Max Mustermann", required: true, show: withoutChange("og") },
      ] },
      { legend: "Wohnfläche", note: "Laut Mietvertrag. Bestimmt die Grundkosten (30 %).", fields: [
        { id: "areaEg", label: "EG", fullLabel: "Wohnfläche EG", unit: "m²", value: "78", required: true },
        { id: "areaOg", label: "OG", fullLabel: "Wohnfläche OG", unit: "m²", value: "78", required: true },
      ] },
    ] },
  { title: "Gas", intro: "Angaben aus der Gasrechnung des Vermieters und die Abschläge der beiden Wohnungen.",
    sections: [
      { legend: "Gasrechnung", fields: [
        { id: "gasCost", label: "Gaskosten gesamt", unit: "€", example: "1800,00", required: true, help: "Rechnungsbetrag inklusive CO₂-Kosten." },
      ] },
      { legend: "CO₂-Angaben auf der Gasrechnung", note: "Die CO₂-Kosten werden herausgerechnet und nach CO₂-Kostenaufteilungsgesetz zwischen Vermieter und Mietern geteilt. Leer lassen, wenn nicht ausgewiesen.", fields: [
        { id: "co2Cost", label: "CO₂-Kosten", unit: "€", example: "145,00" },
        { id: "co2Kg", label: "CO₂-Ausstoß", unit: "kg", example: "3200" },
      ] },
      { legend: "Gas-Vorauszahlungen im Jahr", note: "Summe der Abschläge an den Vermieter. Bei einem Mieterwechsel werden sie je Mieter im Schritt „Mieterwechsel“ erfasst.", fields: [
        { id: "gasPrepayEg", label: "EG", fullLabel: "Gas-Vorauszahlung EG", unit: "€", example: "900,00", show: withoutChange("eg") },
        { id: "gasPrepayOg", label: "OG", fullLabel: "Gas-Vorauszahlung OG", unit: "€", example: "900,00", show: withoutChange("og") },
      ] },
    ] },
  { title: "Wärme & Warmwasser", intro: "Verbrauch im Abrechnungszeitraum (Endstand minus Anfangsstand), nicht der Zählerstand.",
    sections: [
      { legend: "Heizung: Wärmemengenzähler", note: "Verteilung der Heizkosten: 30 % nach Fläche, 70 % nach diesem Verbrauch.", fields: [
        { id: "heatEg", label: "EG", fullLabel: "Wärmemenge Heizung EG", unit: "kWh", example: "7200", required: true },
        { id: "heatOg", label: "OG", fullLabel: "Wärmemenge Heizung OG", unit: "kWh", example: "7600", required: true },
      ] },
      { legend: "Warmwasser: Wärmemengenzähler", note: "Gesamte Wärme für die Warmwasserbereitung. Bestimmt, welcher Teil der Gaskosten auf Warmwasser entfällt.", fields: [
        { id: "wwHeatTotal", label: "Gesamt", fullLabel: "Wärmemenge Warmwasser", unit: "kWh", example: "2600", required: true },
      ] },
      { legend: "Warmwasser: Wasserzähler", note: "Verteilung der Warmwasserkosten: 30 % nach Fläche, 70 % nach diesem Verbrauch.", fields: [
        { id: "wwEg", label: "EG", fullLabel: "Warmwasser EG", unit: "m³", example: "32", required: true },
        { id: "wwOg", label: "OG", fullLabel: "Warmwasser OG", unit: "m³", example: "28", required: true },
      ] },
    ] },
  { title: "Wasser", intro: "Das Kaltwasser für Heizung und Warmwasser läuft über den Wasserzähler des EG. Das EG bezahlt es zunächst, das OG erstattet seinen Anteil.",
    sections: [
      { legend: "Zwischenzähler Kaltwasser", note: "Warmwasser wird nach Verbrauch geteilt, der Rest (z. B. Nachfüllen des Heizkreises) 50/50.", fields: [
        { id: "feedWater", label: "Verbrauch", fullLabel: "Zwischenzähler Kaltwasser", unit: "m³", example: "63", required: true },
      ] },
      { legend: "Preise", note: "Laut Wasserrechnung bzw. Gebührenbescheid. Abwasser wird auf die gesamte Menge berechnet.", fields: [
        { id: "freshPrice", label: "Frischwasser", fullLabel: "Frischwasserpreis", unit: "€/m³", example: "2,30", required: true },
        { id: "wastePrice", label: "Abwasser", fullLabel: "Abwasserpreis", unit: "€/m³", example: "3,10", required: true },
      ] },
    ] },
  { title: "Strom", intro: "Der Allgemeinstrom läuft über den Zähler des EG. Er enthält die Heizung (Brenner, Pumpe, Regelung) und die Beleuchtung.",
    sections: [
      { legend: "Verbrauch im Abrechnungszeitraum", note: "Der Heizungsstrom wird nach Wärme verteilt, die Beleuchtung 50/50.", fields: [
        { id: "electricityTotal", label: "Allgemeinstromzähler", unit: "kWh", example: "176", required: true, help: "Gemessen, inkl. Heizung." },
        { id: "heatingElectricity", label: "Heizungsstrom laut App", unit: "kWh", example: "220", required: true, help: "0 eintragen, falls unbekannt." },
      ] },
      { legend: "Strompreis", fields: [
        { id: "electricityPrice", label: "Preis je kWh", fullLabel: "Strompreis", unit: "€/kWh", example: "0,36", required: true, help: "Brutto, laut Stromrechnung." },
      ] },
      { legend: "Prüfung Heizungsstrom", hasPowerCheck: true, fields: [
        { id: "lightShare", label: "Mindestanteil Beleuchtung", unit: "%", value: "10", required: true, help: "Wird nicht der Heizung zugerechnet." },
      ] },
    ] },
  { title: "Mieterwechsel", when: v => v.changeMode !== "none",
    intro: "Bei einem Mieterwechsel wird jede Wohnung auf die Mieter aufgeteilt (§ 9b HeizkostenV): Verbrauchskosten nach der Zwischenablesung am Auszugstag, Grundkosten Heizung nach Gradtagszahlen, Grundkosten Warmwasser nach Tagen. Für den letzten Mieter ergibt sich der Verbrauch aus dem Jahresverbrauch abzüglich der Vormieter.",
    sections: [...tenantSections("eg"), ...tenantSections("og")] },
  { title: "Vermieter & PDF", intro: "Pflichtangaben für die Heizkostenabrechnung als PDF.",
    sections: [
      { legend: "Datum", fields: [
        { id: "billDate", label: "Datum der Abrechnung", isText: true, isDate: true, required: true },
      ] },
      { legend: "Vermieter", fields: [
        { id: "landlordName", label: "Name", fullLabel: "Name Vermieter", isText: true, example: "Vorname Nachname", required: true },
        { id: "landlordAddress", label: "Anschrift", fullLabel: "Anschrift Vermieter", isText: true, example: "Musterstraße 1, 12345 Musterstadt", required: true, help: "Adressvorschläge ab 4 Zeichen aus OpenStreetMap (Photon). Dafür wird der getippte Text an photon.komoot.io gesendet; die Eingabe von Hand geht immer." },
        { id: "landlordContact", label: "Telefon / E-Mail", fullLabel: "Kontakt Vermieter", isText: true, example: "0123 456789 / name@example.de", required: true },
        { id: "landlordIban", label: "IBAN für Nachzahlungen", fullLabel: "IBAN", isText: true, example: "DE00 0000 0000 0000 0000 00", required: true },
      ] },
      { legend: "Weitere Angaben der Gasrechnung (§ 6a HeizkostenV)", note: "Leer gelassene Felder erscheinen im PDF als fehlende Angabe.", fields: [
        { id: "gasKwh", label: "Gasverbrauch", unit: "kWh", example: "9500" },
        { id: "gasVat", label: "Enthaltene Umsatzsteuer", fullLabel: "Umsatzsteuer Gas", unit: "€", example: "287,00" },
        { id: "gasEnergyTax", label: "Enthaltene Energiesteuer", fullLabel: "Energiesteuer Gas", unit: "€", example: "52,00" },
      ] },
      { legend: "Vorjahresverbrauch Heizung + Warmwasser (§ 6a HeizkostenV)", note: "Aus der Vorjahresabrechnung, für den Pflichtvergleich. Entfällt für Wohnungen mit Mieterwechsel.", fields: [
        { id: "prevEg", label: "EG", fullLabel: "Vorjahresverbrauch EG", unit: "kWh", example: "9800", show: withoutChange("eg") },
        { id: "prevOg", label: "OG", fullLabel: "Vorjahresverbrauch OG", unit: "kWh", example: "10100", show: withoutChange("og") },
      ] },
    ] },
];

// ---------- Derived lookups ----------

STEPS.forEach(step => { step.fields = step.sections.flatMap(section => section.fields); });

export const ALL_FIELDS = STEPS.flatMap(step => step.fields);
export const INPUT_IDS = ALL_FIELDS.map(field => field.id);
export const TEXT_IDS = new Set(ALL_FIELDS.filter(field => field.isText).map(field => field.id));
export const DATE_IDS = ALL_FIELDS.filter(field => field.isDate).map(field => field.id);
export const LABELS = Object.fromEntries(ALL_FIELDS.map(field => [field.id, field.fullLabel ?? field.label]));
/** Index of the result "step" that follows the last input step. */
export const RESULT_STEP = STEPS.length;

const fieldById = Object.fromEntries(ALL_FIELDS.map(field => [field.id, field]));
const sectionByFieldId = {};
STEPS.forEach(step => step.sections.forEach(section => section.fields.forEach(field => { sectionByFieldId[field.id] = section; })));

/** A field is shown when both the field and its section are visible for the current values. */
export function isFieldShown(id, values) {
  const field = fieldById[id], section = sectionByFieldId[id];
  return (!field.show || field.show(values)) && (!section.show || section.show(values));
}

/** Steps with a `when` condition (tenant change) are skipped when it is false. The result step is always active. */
export const isStepActive = (index, values) => index >= STEPS.length || !STEPS[index].when || STEPS[index].when(values);
