// Content of the heating-cost statement for one tenancy (one PDF):
//   page 1  cover letter (DIN 5008 form B) with the result overview
//   page 2  cost breakdown and distribution (§§ 7–9, 9b HeizkostenV)
//   page 3  CO₂ split, consumption information (§ 6a), contacts and water/electricity

import { formatDate } from "../lib/dates.js";
import { fmtEur, fmtNum, isPlaceholder } from "../lib/format.js";
import { round2, share } from "../lib/numbers.js";
import { LABELS } from "../model/steps.js";
import { UNITS, unitField } from "../model/units.js";
import { $ } from "../ui/dom.js";
import { COMPACT_STYLES, GREY, MISSING_STYLE, PAGE, PdfWriter, RED, cellText, isMissing, pdfText } from "./writer.js";

const { left: L, right: R } = PAGE;
const DRAFT_BOX_Y = 92;   // draft notice sits above the subject line on page 1

/** Cell helpers shared by all sections of one statement; they record missing values. */
function createCells(values) {
  const missing = new Set();
  return {
    missing,
    /** Text field value, or a highlighted placeholder if it is empty / still a placeholder. */
    text(id, label = LABELS[id]) {
      const value = String(values[id] ?? "").trim();
      if (!value || isPlaceholder(value)) {
        missing.add(label);
        return { content: pdfText(value || `[${label}]`), styles: MISSING_STYLE };
      }
      return pdfText(value);
    },
    /** Formatted number input, or a highlighted placeholder if the input is empty. */
    number(id, format, label = LABELS[id]) {
      if ($(id).value.trim() === "") {
        missing.add(label);
        return { content: `[${label}]`, styles: MISSING_STYLE };
      }
      return pdfText(format(values[id]));
    },
    /** Right-aligned placeholder without a field behind it. */
    placeholderRight: label => ({ content: `[${label}]`, styles: { ...MISSING_STYLE, halign: "right" } }),
  };
}

const rightAligned = cell => (isMissing(cell) ? { ...cell, styles: { ...MISSING_STYLE, halign: "right" } } : cell);
const amount = (x, decimals = 2) => pdfText(fmtNum(x, decimals));   // number without currency ("EUR" column)
const bold = (content, extra = {}) => ({ content: pdfText(content), styles: { fontStyle: "bold", ...extra } });
const EUR_HEAD = [["", { content: "EUR", styles: { halign: "right" } }]];
const VALUE_HEAD = [["", { content: "Wert", styles: { halign: "right" } }]];

/**
 * Builds the statement for tenancy `tenancy` (from splitByTenant) and returns
 * { doc, missing } with the number of missing values.
 */
export function buildStatement(building, tenants, tenancy) {
  const b = building, v = b.values, t = tenancy;
  const unitInfo = UNITS[t.unit], unitLabel = unitInfo.label;
  const isEg = t.unit === "eg", hasChange = t.count > 1;
  const unit = b.units[t.unit];
  const cells = createCells(v);

  // Whole-unit amounts (rounded); with a tenant change they are split further in section 3a.
  const unitCosts = {
    heat: unit.heat, ww: unit.ww,
    heatBase: round2(unit.heatBase), heatUse: round2(unit.heatUse), wwBase: round2(unit.wwBase), wwUse: round2(unit.wwUse),
  };
  unitCosts.gas = round2(unitCosts.heatBase + unitCosts.heatUse + unitCosts.wwBase + unitCosts.wwUse);

  const ctx = {
    b, v, t, tenants, unit, unitCosts, unitLabel, isEg, hasChange, cells,
    floor: unitInfo.floor,
    usePeriod: hasChange ? `${formatDate(t.from)} - ${formatDate(t.to)}` : "",
    dayPct: hasChange ? ` × ${fmtNum(t.shares.day * 100)} % (Tage)` : "",
    co2Given: v.co2Cost > 0 && v.co2Kg > 0,
    landlord: cells.text("landlordName"),
    landlordAddress: cells.text("landlordAddress"),
    landlordContact: cells.text("landlordContact"),
    tenantName: cells.text(t.nameFieldId),
    house: cells.text("propertyAddress"),
    periodFrom: cells.text("periodFrom", "Beginn Abrechnungszeitraum"),
    periodTo: cells.text("periodTo", "Ende Abrechnungszeitraum"),
    billDate: cells.text("billDate", "Datum der Abrechnung"),
    iban: cells.text("landlordIban", "IBAN"),
  };
  ctx.periodText = pdfText(`${cellText(ctx.periodFrom)} - ${cellText(ctx.periodTo)}`);
  ctx.periodCell = isMissing(ctx.periodFrom) || isMissing(ctx.periodTo) ? { content: ctx.periodText, styles: MISSING_STYLE } : ctx.periodText;

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const w = new PdfWriter(doc);
  doc.setProperties({ title: `Heizkostenabrechnung ${unitLabel}`, author: pdfText(v.landlordName), creator: "Heizkostenrechner EG/OG" });

  coverLetter(w, ctx);
  w.newPage();
  costBreakdown(w, ctx);
  w.newPage();
  co2AndConsumption(w, ctx);
  isEg ? egUtilitiesAppendix(w, ctx) : ogUtilitiesSection(w, ctx);
  finishPages(w, ctx);

  return { doc, missing: cells.missing.size };
}

// ---------- Page 1: cover letter ----------

function coverLetter(w, ctx) {
  const { doc } = w;
  const { v, t, unitLabel, floor, hasChange, isEg } = ctx;

  // Letterhead
  w.y = 18; w.text(ctx.landlord, L, 13, "bold", "left", GREY.black);
  w.y = 23.5; w.font(8, "normal", GREY.muted);
  doc.text(pdfText([cellText(ctx.landlordAddress), cellText(ctx.landlordContact)].filter(Boolean).join("   |   ")), L, w.y);
  doc.setDrawColor(GREY.black); doc.setLineWidth(0.4); doc.line(L, 27, R, 27);

  // Address field (45 mm from the top) with the return-address line
  w.y = 50; w.font(6.5, "normal", GREY.muted);
  doc.text(pdfText(`${cellText(ctx.landlord)} · ${cellText(ctx.landlordAddress)}`), L, w.y);
  doc.setDrawColor(GREY.rule); doc.setLineWidth(0.1); doc.line(L, w.y + 1, L + 85, w.y + 1);
  w.y = 57; w.text(ctx.tenantName, L, 10, "normal", "left", GREY.black);
  w.y += 4.6; w.text(`Wohnung ${unitLabel} (${floor})`, L, 10, "normal", "left", GREY.black);
  w.y += 4.6; w.text(ctx.house, L, 10, "normal", "left", GREY.black);

  // Information block on the right
  const info = [
    ["Abrechnungsobjekt", ctx.house],
    ["Nutzeinheit", `${unitLabel} / ${floor}`],
    ["Abrechnungszeitraum", ctx.periodCell],
    ...(hasChange ? [["Nutzungszeitraum", ctx.usePeriod]] : []),
    ["Wohnfläche", `${fmtNum(ctx.unit.area)} m²`],
    ["Datum", ctx.billDate],
  ];
  w.y = 50;
  for (const [key, cell] of info) {
    w.font(7.5, "normal", GREY.muted); doc.text(key, 125, w.y);
    const lines = doc.splitTextToSize(pdfText(cellText(cell)), R - 155);
    if (isMissing(cell)) w.text({ ...cell, content: lines[0] }, 155, 7.5);
    else { w.font(7.5, "normal", GREY.black); doc.text(lines, 155, w.y); }
    w.y += 4 * Math.max(1, isMissing(cell) ? 1 : lines.length);
  }

  // Subject and text
  w.y = 103;
  w.font(11, "bold", GREY.black);
  doc.text(pdfText(`Heizkosten- und Warmwasserkostenabrechnung ${v.period || ""}`.trim()), L, w.y);
  w.y += 8;
  w.paragraph(isMissing(ctx.tenantName) ? "Sehr geehrte Damen und Herren," : `Guten Tag ${cellText(ctx.tenantName)},`, { gap: 3 });
  const scope = hasChange
    ? `für Ihren Nutzungszeitraum ${ctx.usePeriod} innerhalb des Abrechnungszeitraums ${ctx.periodText}. Wegen des Mieterwechsels wurden die Kosten der Wohnung nach § 9b HeizkostenV auf die Mieter aufgeteilt.`
    : `für den Abrechnungszeitraum ${ctx.periodText}.`;
  const utilitiesNote = isEg ? "" : "Außerdem enthält sie Ihren Anteil an Wasser/Abwasser und Allgemeinstrom, die über die Zähler des EG laufen. ";
  w.paragraph(`nachstehend erhalten Sie die Abrechnung der Kosten für Heizung und Warmwasser ${scope} Die Kosten wurden nach der Heizkostenverordnung (HeizkostenV) verteilt, die CO2-Kosten nach dem Kohlendioxidkostenaufteilungsgesetz (CO2KostAufG). ${utilitiesNote}Die Einzelheiten der Berechnung entnehmen Sie den folgenden Seiten.`, { gap: 5 });

  // Result overview
  const due = t.balance > 0;
  w.label("Ihre Abrechnung im Überblick"); w.y += 2;
  w.table({
    head: EUR_HEAD,
    columnStyles: { 1: { halign: "right", cellWidth: 35 } },
    totals: [2, 4],
    body: [
      ["Kosten für Heizung und Warmwasser", amount(t.gas)],
      ["Anteil CO2-Kosten (Mieteranteil)", amount(t.co2)],
      [bold("Ihre Heizkosten"), bold(fmtNum(t.total))],
      ["abzüglich geleistete Vorauszahlungen", amount(-t.prepayment)],
      [bold(due ? "Nachzahlung zu Ihren Lasten" : "Guthaben zu Ihren Gunsten", { fontSize: 9.5 }), bold(fmtNum(Math.abs(t.balance)), { fontSize: 9.5 })],
    ],
  });
  w.doubleUnderline();

  if (due) {
    w.paragraph(`Bitte überweisen Sie den Betrag von ${fmtEur(t.balance)} innerhalb von 30 Tagen nach Zugang dieser Abrechnung unter Angabe des Verwendungszwecks „Heizkosten ${v.period || ""} ${unitLabel}“ auf folgendes Konto:`, { gap: 1.5 });
    w.y += 2.5; w.font(9, "normal", GREY.muted); doc.text("IBAN", L, w.y);
    w.text(ctx.iban, L + 14, 9, "bold", "left", GREY.black); w.y += 6;
  } else if (t.balance < 0) {
    w.paragraph(`Das Guthaben von ${fmtEur(-t.balance)} wird Ihnen innerhalb von 30 Tagen nach Zugang dieser Abrechnung erstattet.`, { gap: 4 });
  } else {
    w.y += 2;
  }

  if (!isEg) ogUtilitiesOverview(w, ctx);

  w.paragraph("Die Rechnungen und Ablesebelege können Sie nach vorheriger Terminabsprache einsehen. Einwendungen gegen diese Abrechnung teilen Sie bitte spätestens bis zum Ablauf des zwölften Monats nach Zugang mit (§ 556 Abs. 3 BGB).", { gap: 6 });
  closingWithAttachments(w, ctx);
}

/**
 * Closing and signature on the left, attachment note beside it (DIN 5008 allows the note
 * next to the closing from 125 mm when space is short): "Anlagen", then one attachment per line.
 */
function closingWithAttachments(w, { landlord, isEg }) {
  const { doc } = w;
  const attachments = ["Kostenaufstellung und Verteilung", "CO2-Kostenaufteilung", "Verbrauchsinformationen",
    ...(isEg ? [] : ["Wasser/Abwasser und Allgemeinstrom"])];
  const lineHeight = 3.8, noteX = 125;
  w.ensureSpace((attachments.length + 1) * lineHeight);

  const top = w.y;
  w.paragraph("Mit freundlichen Grüßen", { gap: 9 });
  w.y -= 2; w.text(landlord, L, 9, "normal", "left", GREY.black);
  const signatureEnd = w.y + 6;

  w.font(8.5, "bold", GREY.black);
  doc.text("Anlagen", noteX, top);
  w.font(8.5, "normal", GREY.text);
  attachments.forEach((title, i) => doc.text(pdfText(title), noteX, top + lineHeight * (i + 1)));

  w.y = Math.max(signatureEnd, top + lineHeight * attachments.length + 4);
}

/** OG only: water and common electricity are refunded to the EG, shown on page 1 as well. */
function ogUtilitiesOverview(w, { t }) {
  w.label("Wasser/Abwasser und Allgemeinstrom"); w.y += 2;
  w.table({
    head: EUR_HEAD,
    columnStyles: { 1: { halign: "right", cellWidth: 35 } },
    totals: [2],
    body: [
      ["Ihr Anteil Wasser/Abwasser", amount(t.water)],
      ["Ihr Anteil Allgemeinstrom (Heizungsstrom und Beleuchtung)", amount(t.electricity)],
      [bold("Erstattung an das EG", { fontSize: 9.5 }), bold(fmtNum(t.utilities), { fontSize: 9.5 })],
    ],
  });
  w.doubleUnderline();

  const egName = eg => (eg.count > 1 ? `${eg.name} (${formatDate(eg.from)} - ${formatDate(eg.to)})` : "EG");
  const refunds = t.refundTo.filter(r => r.amount > 0);
  w.paragraph(refunds.length > 1
    ? `Diese Kosten hat das EG vorgelegt. Bitte erstatten Sie innerhalb von 30 Tagen ${refunds.map(r => `${fmtEur(r.amount)} an ${egName(r.tenancy)}`).join(" und ")} (nach gemeinsamen Tagen aufgeteilt). Die Berechnung finden Sie in Abschnitt 7.`
    : `Diese Kosten hat das EG vorgelegt. Bitte erstatten Sie ${refunds.length && refunds[0].tenancy.count > 1 ? egName(refunds[0].tenancy) : "dem EG"} ${fmtEur(t.utilities)} innerhalb von 30 Tagen. Die Berechnung finden Sie in Abschnitt 7.`, { gap: 4 });
}

// ---------- Page 2: cost breakdown ----------

function costBreakdown(w, ctx) {
  const { b, v, t, unit, unitCosts, unitLabel, floor, hasChange, cells, co2Given } = ctx;

  w.label("Kostenaufstellung und Verteilung", 11); w.y += 3;
  w.keyValues([["Nutzer", ctx.tenantName], ["Nutzeinheit", `${unitLabel} / ${floor}`], ["Abrechnungszeitraum", ctx.periodCell],
    ...(hasChange ? [["Nutzungszeitraum", ctx.usePeriod]] : [])], 40);

  if (!co2Given) cells.missing.add("CO2-Kosten und CO2-Ausstoß laut Gasrechnung");

  w.band("1  Gesamtkosten der Heizungs- und Warmwasseranlage", 45);
  w.table({
    head: [["Kostenart", { content: "EUR", styles: { halign: "right" } }]],
    columnStyles: { 1: { halign: "right", cellWidth: 35 } },
    totals: [2],
    body: [
      ["Brennstoffkosten Erdgas laut Rechnung (einschließlich CO2-Kosten)", amount(v.gasCost)],
      ["abzüglich CO2-Kosten (gesonderte Aufteilung, Abschnitt 4)", co2Given ? amount(-v.co2Cost) : cells.placeholderRight("CO2-Kosten")],
      [bold("Zu verteilende Kosten"), bold(fmtNum(b.netGas))],
    ],
  });
  w.keyValues([
    ["Brennstoffverbrauch Erdgas", cells.number("gasKwh", x => `${fmtNum(x, 0)} kWh`, "Gasverbrauch laut Rechnung (kWh)")],
    ["Abgegebene Wärme (Wärmemengenzähler)", `${fmtNum(b.delivered, 0)} kWh`],
  ]);

  w.band("2  Aufteilung auf Heizung und Warmwasser (§ 9 HeizkostenV)", 40);
  w.paragraph("Die auf die Warmwasserbereitung entfallende Wärmemenge wird mit einem Wärmemengenzähler gemessen.", { size: 8, color: GREY.muted, gap: 1 });
  w.table({
    head: [["", { content: "kWh", styles: { halign: "right" } }, { content: "Anteil %", styles: { halign: "right" } }, { content: "EUR", styles: { halign: "right" } }]],
    columnStyles: { 1: { halign: "right", cellWidth: 28 }, 2: { halign: "right", cellWidth: 24 }, 3: { halign: "right", cellWidth: 35 } },
    totals: [2],
    body: [
      ["Heizung", amount(b.heatTotal, 0), amount(share(b.heatTotal, b.delivered) * 100), amount(b.heatPool)],
      ["Warmwasser", amount(v.wwHeatTotal, 0), amount(share(v.wwHeatTotal, b.delivered) * 100), amount(b.wwPool)],
      [bold("Summe"), bold(fmtNum(b.delivered, 0)), bold("100,00"), bold(fmtNum(b.netGas))],
    ],
  });

  w.band("3  Verteilung auf Ihre Nutzeinheit (§§ 7, 8 HeizkostenV)", 58);
  const unitPrice = (pool, units) => (units > 0 ? amount(pool / units, 6) : "-");
  const headCell = (text, i) => ({ content: text, styles: { halign: i === 0 || i === 2 ? "left" : "right" } });
  w.table({
    styles: COMPACT_STYLES,
    head: [["Kostenart", "Gesamtkosten EUR", "Schlüssel", "Gesamteinheiten", "EUR je Einheit",
      hasChange ? "Einheiten Wohnung" : "Ihre Einheiten", hasChange ? "Anteil Wohnung EUR" : "Ihr Anteil EUR"].map(headCell)],
    columnStyles: { 1: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
    totals: [4],
    body: [
      ["Heizung Grundkosten 30 %", amount(b.heatBasePool), "m² Wohnfläche", amount(b.totalArea), unitPrice(b.heatBasePool, b.totalArea), amount(unit.area), amount(unitCosts.heatBase)],
      ["Heizung Verbrauchskosten 70 %", amount(b.heatUsePool), "kWh Wärme", amount(b.heatTotal, 0), unitPrice(b.heatUsePool, b.heatTotal), amount(unitCosts.heat, 0), amount(unitCosts.heatUse)],
      ["Warmwasser Grundkosten 30 %", amount(b.wwBasePool), "m² Wohnfläche", amount(b.totalArea), unitPrice(b.wwBasePool, b.totalArea), amount(unit.area), amount(unitCosts.wwBase)],
      ["Warmwasser Verbrauchskosten 70 %", amount(b.wwUsePool), "m³ Warmwasser", amount(b.wwM3, 3), unitPrice(b.wwUsePool, b.wwM3), amount(unitCosts.ww, 3), amount(unitCosts.wwUse)],
      [{ content: hasChange ? `Kosten der Wohnung ${unitLabel} für Heizung und Warmwasser` : "Ihre Kosten für Heizung und Warmwasser", colSpan: 6, styles: { fontStyle: "bold" } },
        bold(fmtNum(unitCosts.gas), { halign: "right" })],
    ],
  });

  if (hasChange) {
    w.paragraph("Formel: Gesamtkosten × Anteil % ÷ Gesamteinheiten = EUR je Einheit; EUR je Einheit × Einheiten = Anteil.", { size: 7.3, color: GREY.muted });
    tenantSplitSection(w, ctx, headCell);
  }
  w.paragraph("Formel: Gesamtkosten × Anteil % ÷ Gesamteinheiten = EUR je Einheit; EUR je Einheit × Ihre Einheiten = Ihr Anteil. Verbrauchswerte = Endstand abzüglich Anfangsstand im Abrechnungszeitraum.", { size: 7.3, color: GREY.muted });
}

/** Section 3a: how the unit's costs are split among its tenants (§ 9b HeizkostenV). */
function tenantSplitSection(w, ctx, headCell) {
  const { t, unitCosts, tenants } = ctx;
  w.band("3a  Aufteilung bei Nutzerwechsel (§ 9b HeizkostenV)", 62);
  w.paragraph("Die Verbrauchskosten werden nach der Zwischenablesung am Tag des Wechsels verteilt, die Grundkosten der Heizung nach Gradtagszahlen und die Grundkosten des Warmwassers nach Tagen.", { size: 8, color: GREY.muted, gap: 1 });
  w.table({
    styles: COMPACT_STYLES,
    head: [["Kostenart", "Kosten Wohnung EUR", "Aufteilung nach", "Wohnung gesamt", "Ihr Zeitraum", "Ihr Anteil EUR"].map(headCell)],
    columnStyles: { 1: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
    totals: [4],
    body: [
      ["Heizung Grundkosten", amount(unitCosts.heatBase), "Gradtagszahlen", pdfText(`${fmtNum(tenants.periodGradtag, 1)} ‰`), pdfText(`${fmtNum(t.gradtag, 1)} ‰`), amount(t.heatBase)],
      ["Heizung Verbrauchskosten", amount(unitCosts.heatUse), "Zwischenablesung", pdfText(`${fmtNum(unitCosts.heat, 0)} kWh`), pdfText(`${fmtNum(t.heat, 0)} kWh`), amount(t.heatUse)],
      ["Warmwasser Grundkosten", amount(unitCosts.wwBase), "Tage", pdfText(`${tenants.periodDays} Tage`), pdfText(`${t.days} Tage`), amount(t.wwBase)],
      ["Warmwasser Verbrauchskosten", amount(unitCosts.wwUse), "Zwischenablesung", pdfText(`${fmtNum(unitCosts.ww, 3)} m³`), pdfText(`${fmtNum(t.ww, 3)} m³`), amount(t.wwUse)],
      [{ content: "Ihre Kosten für Heizung und Warmwasser", colSpan: 5, styles: { fontStyle: "bold" } }, bold(fmtNum(t.gas), { halign: "right" })],
    ],
  });
  w.paragraph(`Gradtagszahlen je Monat (Jahr = 1000 Promille): Jan 170, Feb 150, Mär 130, Apr 80, Mai 40, Jun-Aug zusammen 40, Sep 30, Okt 80, Nov 120, Dez 160; angebrochene Monate tageweise. Ihr Nutzungszeitraum ${ctx.usePeriod}.`, { size: 7.3, color: GREY.muted });
}

// ---------- Page 3: CO₂, consumption information, contacts ----------

function co2AndConsumption(w, ctx) {
  const { b, v, t, unit, hasChange, cells, co2Given } = ctx;

  w.band("4  Aufteilung der CO2-Kosten (CO2KostAufG)", 58);
  w.table({
    head: VALUE_HEAD,
    columnStyles: { 1: { halign: "right", cellWidth: 45 } },
    totals: [7],
    body: [
      ["CO2-Ausstoß des Gebäudes laut Brennstoffrechnung", co2Given ? pdfText(`${fmtNum(v.co2Kg, 0)} kg`) : cells.placeholderRight("CO2-Ausstoß")],
      ["CO2-Kosten laut Brennstoffrechnung", co2Given ? pdfText(`${fmtNum(v.co2Cost)} EUR`) : cells.placeholderRight("CO2-Kosten")],
      [pdfText(`CO2-Ausstoß je m² Wohnfläche und Jahr (${fmtNum(v.co2Kg, 0)} kg ÷ ${fmtNum(b.totalArea)} m² × 12 ÷ ${fmtNum(v.billingMonths, 0)} Monate)`), pdfText(`${fmtNum(b.specCo2)} kg/m²/a`)],
      ["Einstufung nach Anlage zum CO2KostAufG", pdfText(b.stage.label)],
      ["Anteil Vermieter / Mieter", pdfText(`${fmtNum(b.stage.landlord * 100, 0)} % / ${fmtNum(b.stage.tenant * 100, 0)} %`)],
      ["vom Vermieter getragen", pdfText(`${fmtNum(b.co2Landlord)} EUR`)],
      ["von den Mietern zu tragen", pdfText(`${fmtNum(b.co2Tenant)} EUR`)],
      [bold(`Ihr Anteil (nach Wärmeverbrauch ${fmtNum(t.demandShare * 100)} %)`), bold(`${fmtNum(t.co2)} EUR`, { halign: "right" })],
    ],
  });

  w.band("5  Verbrauchsinformationen (§ 6a HeizkostenV)", 52);
  const prevId = unitField("prev", t.unit);
  const previous = v[prevId], hasPrevious = $(prevId).value.trim() !== "";
  const buildingAverage = share(b.units.eg.demand + b.units.og.demand, b.totalArea);
  w.table({
    head: VALUE_HEAD,
    columnStyles: { 1: { halign: "right", cellWidth: 45 } },
    body: [
      [`Ihr Wärmeverbrauch Heizung und Warmwasser im ${hasChange ? "Nutzungszeitraum" : "Abrechnungszeitraum"}`, pdfText(`${fmtNum(t.demand, 0)} kWh`)],
      ["Ihr Wärmeverbrauch je m² Wohnfläche", pdfText(`${fmtNum(share(t.demand, unit.area), 1)} kWh/m²`)],
      ["Ihr Wärmeverbrauch im Vorjahreszeitraum", hasChange ? "entfällt (Nutzerwechsel)" : rightAligned(cells.number(prevId, x => `${fmtNum(x, 0)} kWh`))],
      ["Veränderung gegenüber dem Vorjahr", !hasChange && hasPrevious && previous > 0 ? pdfText(`${t.demand >= previous ? "+" : ""}${fmtNum((t.demand / previous - 1) * 100, 1)} %`) : "-"],
      [hasChange ? "Durchschnitt aller Nutzer im Gebäude je m² (auf Ihren Zeitraum umgerechnet nach Gradtagszahlen)" : "Durchschnittsverbrauch aller Nutzer im Gebäude je m²",
        pdfText(`${fmtNum(buildingAverage * (hasChange ? t.shares.gradtag : 1), 1)} kWh/m²`)],
      ["Eingesetzter Energieträger / Brennstoffmix", "Erdgas 100 %"],
      ["Treibhausgasemissionen Ihrer Nutzeinheit (anteilig)", co2Given ? pdfText(`${fmtNum(v.co2Kg * t.demandShare, 0)} kg CO2`) : cells.placeholderRight("CO2-Ausstoß")],
    ],
  });

  w.font(8, "bold", GREY.black); w.ensureSpace(32);
  w.doc.text("Steuern, Abgaben und Zölle in den Brennstoffkosten (Gebäude)", L, w.y + 1); w.y += 2.5;
  const taxCell = (id, label) => rightAligned(cells.number(id, x => fmtNum(x), label));
  w.table({
    head: EUR_HEAD,
    columnStyles: { 1: { halign: "right", cellWidth: 45 } },
    body: [
      ["Umsatzsteuer", taxCell("gasVat", "Umsatzsteuer laut Gasrechnung")],
      ["Energiesteuer", taxCell("gasEnergyTax", "Energiesteuer laut Gasrechnung")],
      ["CO2-Preis nach Brennstoffemissionshandelsgesetz (BEHG)", co2Given ? amount(v.co2Cost) : cells.placeholderRight("CO2-Kosten")],
    ],
  });
  w.paragraph("Vorjahreswerte sind nicht witterungsbereinigt. Der Wärmeverbrauch für Warmwasser ist Ihnen anteilig nach Ihrem Warmwasserverbrauch zugeordnet.", { size: 7.3, color: GREY.muted, gap: 3 });

  w.band("6  Informationen und Kontakte", 28);
  w.keyValues([
    ["Energieberatung", "Verbraucherzentrale Energieberatung, www.verbraucherzentrale-energieberatung.de"],
    ["Energieagentur", "Deutsche Energie-Agentur (dena), www.dena.de"],
    ["Streitbeilegung", "Universalschlichtungsstelle des Bundes, Zentrum für Schlichtung e. V., Straßburger Straße 8, 77694 Kehl am Rhein, www.verbraucher-schlichter.de"],
  ], 40);
}

// ---------- Water and common electricity ----------

/** EG: informative appendix with the EG share and the refund received from the OG. */
function egUtilitiesAppendix(w, { b, t, hasChange, dayPct }) {
  w.band("Anlage  Wasser/Abwasser und Allgemeinstrom (nicht Teil der Heizkostenabrechnung)", 62);
  w.paragraph(`Diese Kosten laufen über die Zähler des EG. Das EG legt sie vor, das OG erstattet seinen Anteil.${hasChange ? " Ihr Anteil und die Erstattung beziehen sich auf Ihren Nutzungszeitraum." : ""}`, { size: 8, color: GREY.muted, gap: 1 });
  const refunds = t.refundFrom.filter(r => r.amount > 0);
  const refundTotal = round2(refunds.reduce((sum, r) => sum + r.amount, 0));
  const fromLabel = og => `Erstattung vom OG${og.count > 1 ? ` - ${og.name} (${formatDate(og.from)} - ${formatDate(og.to)})` : ""}`;
  w.table({
    head: [["Position", { content: "EUR", styles: { halign: "right" } }]],
    columnStyles: { 1: { halign: "right", cellWidth: 30 } },
    totals: [3, 4 + refunds.length],
    body: [
      ["Ihr Anteil Wasser/Abwasser", amount(t.water)],
      [pdfText(`Ihr Anteil Heizungsstrom (${fmtNum(b.heatKwh, 1)} kWh × ${fmtNum(t.demandShare * 100)} % nach Wärme)`), amount(t.elHeat)],
      [pdfText(`Ihr Anteil Beleuchtung (${fmtNum(b.restKwh, 1)} kWh × 50 %${dayPct})`), amount(t.light)],
      [bold("Ihr Anteil gesamt"), bold(fmtNum(t.utilities))],
      ...refunds.map(r => [pdfText(fromLabel(r.tenancy)), amount(r.amount)]),
      [bold("Erstattung vom OG gesamt"), bold(fmtNum(refundTotal))],
    ],
  });
}

/** OG: section 7 with every item and its calculation; the total is refunded to the EG. */
function ogUtilitiesSection(w, { b, v, t, dayPct }) {
  const waterRows = [
    ["Frischwasser Warmwasser", `${fmtNum(t.ww, 3)} m³ × ${fmtNum(v.freshPrice, 4)} €/m³`, t.freshWw],
    ["Frischwasser Nachfüllung Heizkreis", `${fmtNum(b.refill, 3)} m³ × ${fmtNum(v.freshPrice, 4)} €/m³ × 50 %${dayPct}`, t.refillFresh],
    ["Abwasser Warmwasser", `${fmtNum(t.ww, 3)} m³ × ${fmtNum(v.wastePrice, 4)} €/m³`, t.wasteWw],
    ["Abwasser Nachfüllung Heizkreis", `${fmtNum(b.refill, 3)} m³ × ${fmtNum(v.wastePrice, 4)} €/m³ × 50 %${dayPct}`, t.refillWaste],
  ];
  const electricityRows = [
    ["Heizungsstrom", `${fmtNum(b.heatKwh, 1)} kWh × ${fmtNum(v.electricityPrice, 4)} €/kWh × ${fmtNum(t.demandShare * 100)} % (nach Wärme)`, t.elHeat],
    ["Beleuchtung", `${fmtNum(b.restKwh, 1)} kWh × ${fmtNum(v.electricityPrice, 4)} €/kWh × 50 %${dayPct}`, t.light],
  ];
  const toRow = ([label, calculation, value]) => [pdfText(label), pdfText(calculation), amount(value)];

  w.band("7  Wasser/Abwasser und Allgemeinstrom (Erstattung an das EG)", 80);
  w.paragraph("Kaltwasser für Heizung und Warmwasser sowie der Allgemeinstrom laufen über die Zähler des EG. Warmwasser wird nach Verbrauch geteilt, das Nachfüllen des Heizkreises je zur Hälfte. Der Heizungsstrom wird nach Wärmeverbrauch verteilt, die Beleuchtung je zur Hälfte.", { size: 8, color: GREY.muted, gap: 1 });
  w.table({
    head: [["Position", "Berechnung", { content: "EUR", styles: { halign: "right" } }]],
    columnStyles: { 0: { cellWidth: 52 }, 2: { halign: "right", cellWidth: 28 } },
    totals: [4, 7, 8],
    body: [
      ...waterRows.map(toRow),
      [bold("Summe Wasser/Abwasser"), "", bold(fmtNum(t.water))],
      ...electricityRows.map(toRow),
      [bold("Summe Allgemeinstrom"), "", bold(fmtNum(t.electricity))],
      [bold("Erstattung an das EG"), "", bold(fmtNum(t.utilities))],
    ],
  });
  w.keyValues([["Grundlage", pdfText(`Zwischenzähler Kaltwasser ${fmtNum(v.feedWater, 3)} m³, davon Warmwasser EG/OG ${fmtNum(b.wwM3, 3)} m³ und Nachfüllung ${fmtNum(b.refill, 3)} m³; Allgemeinstromzähler ${fmtNum(v.electricityTotal, 1)} kWh, davon Heizung ${fmtNum(b.heatKwh, 1)} kWh`)]], 30);
}

// ---------- All pages: draft notice, watermark, fold marks, header and footer ----------

function finishPages(w, ctx) {
  const { doc } = w;
  const { v, unitLabel, cells } = ctx;
  const pages = doc.getNumberOfPages();
  const isDraft = cells.missing.size > 0;

  if (isDraft) {
    doc.setPage(1);
    w.font(7, "normal", RED);
    let list = doc.splitTextToSize(pdfText([...cells.missing].join(" · ")), PAGE.width - 4);
    if (list.length > 1) list = [list[0].replace(/\s*\S*$/, " …")];
    doc.setDrawColor(...RED); doc.setLineWidth(0.3);
    doc.rect(L, DRAFT_BOX_Y - 4, PAGE.width, 8.5, "S");
    w.font(7.5, "bold", RED);
    doc.text("ENTWURF - fehlende Angaben sind rot markiert:", L + 2, DRAFT_BOX_Y - 0.5);
    w.font(7, "normal", RED);
    doc.text(list, L + 2, DRAFT_BOX_Y + 3);
  }

  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    if (isDraft) {
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.06 }));
      w.font(80, "bold", GREY.black);
      doc.text("ENTWURF", 45, 215, { angle: 35 });
      doc.restoreGraphicsState();
    }
    // Fold and punch marks (DIN 5008)
    doc.setDrawColor(GREY.rule); doc.setLineWidth(0.2);
    doc.line(4, 105, 8, 105); doc.line(4, 148.5, 7, 148.5); doc.line(4, 210, 8, 210);
    // Running header on follow-up pages
    if (page > 1) {
      w.font(7.5, "normal", GREY.muted);
      doc.text(pdfText(`Heizkostenabrechnung ${v.period || ""} · Nutzeinheit ${unitLabel}`), L, 20);
      doc.text(pdfText(cellText(ctx.tenantName)), R, 20, { align: "right" });
      doc.setDrawColor(GREY.rule); doc.setLineWidth(0.1); doc.line(L, 22, R, 22);
    }
    // Footer
    doc.setDrawColor(GREY.rule); doc.setLineWidth(0.1); doc.line(L, 280, R, 280);
    w.font(6.8, "normal", GREY.muted);
    doc.text(pdfText([cellText(ctx.landlord), cellText(ctx.landlordAddress), "IBAN " + cellText(ctx.iban)].join("  ·  ")), L, 284);
    doc.text(`Seite ${page} von ${pages}`, R, 284, { align: "right" });
  }
}
