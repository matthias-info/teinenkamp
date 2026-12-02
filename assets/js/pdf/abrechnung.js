// Heizkostenabrechnung als PDF (jsPDF + jspdf-autotable)
import { eur, fmtDate, isPlaceholder, num, parseDate, round2, share } from "../lib/format.js";
import { compute } from "../model/calc.js";
import { labelOf } from "../model/fields.js";
import { computeTenants } from "../model/tenants.js";
import { $, collect, say } from "../ui/dom.js";

export const PDF_LIBS = [
  // jsPDF 4.2.1 (aktuell, inkl. Sicherheitskorrekturen) und jspdf-autotable 5.0.9 (unterstützt jsPDF 2–4)
  "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js",
  "https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.9/dist/jspdf.plugin.autotable.js",
];
let pdfLibsLoading = null;
export function loadPdfLibs() {
  if (window.jspdf?.jsPDF && typeof window.autoTable === "function") return Promise.resolve();
  if (!pdfLibsLoading) {
    pdfLibsLoading = PDF_LIBS.reduce((p, src) => p.then(() => new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = () => fail(new Error(src));
      document.head.appendChild(s);
    })), Promise.resolve()).catch(e => { pdfLibsLoading = null; throw e; });
  }
  return pdfLibsLoading;
}

export async function exportPdf(unitKey, index) {
  say("PDF wird erstellt …");
  try { await loadPdfLibs(); }
  catch { say("PDF-Bibliothek konnte nicht geladen werden – Internetverbindung prüfen."); return; }
  const r = compute(collect());
  const t = computeTenants(r);
  const sg = t[unitKey][index - 1];
  const { doc, missing } = buildPdf(r, t, sg);
  const year = parseDate(r.v.periodTo)?.getFullYear() || r.v.period || "";
  const who = sg.n > 1 ? "_" + String(sg.name).trim().replace(/[^0-9A-Za-zÄÖÜäöüß-]+/g, "_") : "";
  doc.save(`Heizkostenabrechnung_${year ? year + "_" : ""}${sg.u.toUpperCase()}${who}.pdf`);
  say(missing ? `PDF als Entwurf erstellt – ${missing} Angabe(n) fehlen noch (rot markiert).` : "PDF erstellt.");
}

// Abrechnung für einen Mieter (sg = Mieter-Abschnitt aus computeTenants)
export function buildPdf(r, t, sg) {
  const v = r.v, isEg = sg.u === "eg", unit = sg.u.toUpperCase(), multi = sg.n > 1;
  const Cap = isEg ? "Eg" : "Og";
  const pick = (eg, og) => (isEg ? eg : og);
  const r2 = round2;
  const given = id => $(id).value.trim() !== "";
  // Standardschrift (WinAnsi): Sonderzeichen ersetzen, die sie nicht kennt
  const S = s => String(s ?? "").replace(/₂/g, "2").replace(/−/g, "-").replace(/→/g, "->")
    .replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/\s?‰/g, " Promille").replace(/[\u202f\u00a0]/g, " ");
  // Zurückhaltend wie bei Abrechnungsdienstleistern: Schwarz, Grautöne, Haarlinien.
  // Rot nur für fehlende Angaben.
  const K = { black:0, text:20, grey:95, rule:160, hair:205, band:228, light:243 };
  const RED = [190, 0, 0], PHFILL = [255, 244, 204];
  const PH = { textColor:RED, fillColor:PHFILL, fontStyle:"bold" };

  // --- Werte dieses Mieters (bereits gerundet; Summen gehen auf) ---
  const u = {
    area: pick(v.areaEg, v.areaOg), heat: sg.heat, ww: sg.ww,
    heatBase: sg.heatBase, heatUse: sg.heatUse, wwBase: sg.wwBase, wwUse: sg.wwUse,
    co2: sg.co2, prepay: sg.prepayR, ds: sg.ds, kwh: sg.kwh,
    gas: sg.gas, total: sg.total, balance: sg.balance,
    prevId: pick("prevEg", "prevOg"), tenantId: sg.nameId,
    floor: isEg ? "Erdgeschoss" : "Obergeschoss",
  };
  // Werte der ganzen Wohnung (für die Aufteilung bei Nutzerwechsel)
  const flat = {
    heat: v["heat" + Cap], ww: v["ww" + Cap],
    heatBase: r2(r["heatBase" + Cap]), heatUse: r2(r["heatUse" + Cap]), wwBase: r2(r["wwBase" + Cap]), wwUse: r2(r["wwUse" + Cap]),
  };
  flat.gas = r2(flat.heatBase + flat.heatUse + flat.wwBase + flat.wwUse);
  const usePeriod = multi ? `${fmtDate(sg.from)} - ${fmtDate(sg.to)}` : "";
  const dayPct = multi ? ` × ${num(sg.share.day * 100)} % (Tage)` : "";

  // OG: Wasser/Abwasser und Allgemeinstrom (über die Zähler des EG vorgelegt) als Teil der Abrechnung
  const og = {
    rows: [
      ["Frischwasser Warmwasser", `${num(sg.ww, 3)} m³ × ${num(v.freshPrice, 4)} €/m³`, sg.freshWw],
      ["Frischwasser Nachfüllung Heizkreis", `${num(r.refill, 3)} m³ × ${num(v.freshPrice, 4)} €/m³ × 50 %${dayPct}`, sg.refillFresh],
      ["Abwasser Warmwasser", `${num(sg.ww, 3)} m³ × ${num(v.wastePrice, 4)} €/m³`, sg.wasteWw],
      ["Abwasser Nachfüllung Heizkreis", `${num(r.refill, 3)} m³ × ${num(v.wastePrice, 4)} €/m³ × 50 %${dayPct}`, sg.refillWaste],
    ],
    elRows: [
      ["Heizungsstrom", `${num(r.heatKwh, 1)} kWh × ${num(v.electricityPrice, 4)} €/kWh × ${num(sg.ds * 100)} % (nach Wärme)`, sg.elHeat],
      ["Beleuchtung", `${num(r.restKwh, 1)} kWh × ${num(v.electricityPrice, 4)} €/kWh × 50 %${dayPct}`, sg.light],
    ],
    water: sg.water, el: sg.el, total: sg.util,
  };
  const egName = e => (e.n > 1 ? `${e.name} (${fmtDate(e.from)} - ${fmtDate(e.to)})` : "EG");

  // --- Platzhalter / fehlende Angaben ---
  const missing = new Set();
  const txt = (id, label = labelOf[id]) => {
    const s = String(v[id] ?? "").trim();
    if (!s || isPlaceholder(s)) { missing.add(label); return { content:S(s || `[${label}]`), styles:PH }; }
    return S(s);
  };
  const numCell = (id, fmt, label = labelOf[id]) => {
    if (!given(id)) { missing.add(label); return { content:`[${label}]`, styles:PH }; }
    return S(fmt(v[id]));
  };
  const plain = c => (typeof c === "object" ? c.content : c);
  const isMissing = c => typeof c === "object" && c.styles === PH;

  const N = (x, d = 2) => S(num(x, d));          // Zahl ohne Währung (Spalte "EUR")
  const B = (content, extra = {}) => ({ content:S(content), styles:{ fontStyle:"bold", ...extra } });

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:"mm", format:"a4", compress:true });
  const L = 22, RGT = 190, W = RGT - L, TOP = 40, BOTTOM = 272;
  let y = TOP;

  const font = (size, style = "normal", gray = K.text) => {
    doc.setFont("helvetica", style); doc.setFontSize(size);
    Array.isArray(gray) ? doc.setTextColor(...gray) : doc.setTextColor(gray);
  };
  const ensure = h => { if (y + h > BOTTOM) { doc.addPage(); y = TOP; } };
  const para = (text, { size = 9, style = "normal", gray = K.text, gap = 1.6, x = L, width = W } = {}) => {
    font(size, style, gray);
    const lines = doc.splitTextToSize(S(text), width);
    const h = lines.length * size * 0.43;
    ensure(h + gap);
    doc.text(lines, x, y);
    y += h + gap;
  };
  // Einzelner Text, Platzhalter rot und hinterlegt
  const put = (c, x, size, style = "normal", align = "left", gray = K.text) => {
    const s = plain(c);
    if (isMissing(c)) {
      font(size, "bold", RED);
      const w = doc.getTextWidth(s);
      doc.setFillColor(...PHFILL);
      doc.rect((align === "right" ? x - w : x) - 0.5, y - size * 0.34, w + 1, size * 0.45, "F");
    } else font(size, style, gray);
    doc.text(s, x, y, { align });
  };
  // Grauer Abschnittsbalken wie bei ista/Techem
  // keep = Höhe des ganzen Abschnitts (mm): passt er nicht mehr, beginnt er auf neuer Seite
  const band = (title, keep = 18) => {
    ensure(keep + 3); y += 3;
    doc.setFillColor(K.band); doc.rect(L, y - 4.2, W, 6, "F");
    font(9, "bold", K.black); doc.text(S(title), L + 2, y);
    y += 5;
  };
  // Tabelle: weiß, Haarlinien, fette Linie über Summenzeilen
  const table = ({ totals = [], lines = true, ...opts }) => {
    window.autoTable(doc, {
      startY:y, margin:{ left:L, right:210 - RGT, top:TOP, bottom:297 - BOTTOM },
      theme:"plain", pageBreak:"avoid", rowPageBreak:"avoid",
      styles:{ font:"helvetica", fontSize:8.3, cellPadding:{ top:1.25, bottom:1.25, left:1.6, right:1.6 }, textColor:K.text, lineWidth:0 },
      headStyles:{ fontStyle:"bold", textColor:K.black, fontSize:7.8 },
      ...opts,
      didDrawCell:d => {
        if (!lines) return;
        const { x, y:cy, width, height } = d.cell;
        if (d.section === "head") { doc.setDrawColor(K.black); doc.setLineWidth(0.3); doc.line(x, cy + height, x + width, cy + height); }
        if (d.section === "body") {
          const isTotal = totals.includes(d.row.index);
          doc.setDrawColor(isTotal ? K.black : K.hair); doc.setLineWidth(isTotal ? 0.3 : 0.1);
          if (isTotal) doc.line(x, cy, x + width, cy);
          else if (d.row.index < d.table.body.length - 1) doc.line(x, cy + height, x + width, cy + height);
        }
      },
    });
    y = doc.lastAutoTable.finalY + 3;
  };
  const kv = (rows, keyWidth = 62) => table({
    columnStyles:{ 0:{ cellWidth:keyWidth, textColor:K.grey }, 1:{ fontStyle:"normal" } },
    styles:{ font:"helvetica", fontSize:8.3, cellPadding:{ top:0.7, bottom:0.7, left:0, right:1 }, textColor:K.text, lineWidth:0 },
    body:rows, lines:false,
  });

  doc.setProperties({ title:`Heizkostenabrechnung ${unit}`, author:S(v.landlordName), creator:"Heizkostenrechner EG/OG" });

  const lName = txt("landlordName"), lAddr = txt("landlordAddress"), lContact = txt("landlordContact");
  const tenant = txt(u.tenantId), house = txt("propertyAddress");
  const pFrom = txt("periodFrom", "Beginn Abrechnungszeitraum"), pTo = txt("periodTo", "Ende Abrechnungszeitraum");
  const bill = txt("billDate", "Datum der Abrechnung");
  const iban = txt("landlordIban", "IBAN");
  const periodTxt = S(`${plain(pFrom)} - ${plain(pTo)}`);
  const periodCell = isMissing(pFrom) || isMissing(pTo) ? { content:periodTxt, styles:PH } : periodTxt;
  const due = u.balance > 0;

  // ================= Seite 1: Anschreiben (DIN 5008, Form B) =================
  // Briefkopf
  y = 18; put(lName, L, 13, "bold", "left", K.black);
  y = 23.5; font(8, "normal", K.grey);
  doc.text(S([plain(lAddr), plain(lContact)].filter(Boolean).join("   |   ")), L, y);
  doc.setDrawColor(K.black); doc.setLineWidth(0.4); doc.line(L, 27, RGT, 27);

  // Anschriftfeld (45 mm von oben)
  y = 50; font(6.5, "normal", K.grey);
  doc.text(S(`${plain(lName)} · ${plain(lAddr)}`), L, y);
  doc.setDrawColor(K.rule); doc.setLineWidth(0.1); doc.line(L, y + 1, L + 85, y + 1);
  y = 57; put(tenant, L, 10, "normal", "left", K.black);
  y += 4.6; put(`Wohnung ${unit} (${u.floor})`, L, 10, "normal", "left", K.black);
  y += 4.6; put(house, L, 10, "normal", "left", K.black);

  // Informationsblock rechts
  const info = [
    ["Abrechnungsobjekt", house],
    ["Nutzeinheit", `${unit} / ${u.floor}`],
    ["Abrechnungszeitraum", periodCell],
    ...(multi ? [["Nutzungszeitraum", usePeriod]] : []),
    ["Wohnfläche", `${num(u.area)} m²`],
    ["Datum", bill],
  ];
  y = 50;
  info.forEach(([k, c]) => {
    font(7.5, "normal", K.grey); doc.text(k, 125, y);
    const s = plain(c);
    const lines = doc.splitTextToSize(S(s), RGT - 155);
    if (isMissing(c)) { put({ ...c, content:lines[0] }, 155, 7.5); }
    else { font(7.5, "normal", K.black); doc.text(lines, 155, y); }
    y += 4 * Math.max(1, isMissing(c) ? 1 : lines.length);
  });

  // Betreff und Text
  y = 103;
  const entwurfY = 92;                       // Platz für Entwurfs-Hinweis über dem Betreff
  font(11, "bold", K.black);
  doc.text(S(`Heizkosten- und Warmwasserkostenabrechnung ${v.period || ""}`.trim()), L, y);
  y += 8;
  const tName = plain(tenant);
  para(isMissing(tenant) ? "Sehr geehrte Damen und Herren," : `Guten Tag ${tName},`, { gap:3 });
  para(`nachstehend erhalten Sie die Abrechnung der Kosten für Heizung und Warmwasser ${multi ? `für Ihren Nutzungszeitraum ${usePeriod} innerhalb des Abrechnungszeitraums ${periodTxt}. Wegen des Mieterwechsels wurden die Kosten der Wohnung nach § 9b HeizkostenV auf die Mieter aufgeteilt.` : `für den Abrechnungszeitraum ${periodTxt}.`} Die Kosten wurden nach der Heizkostenverordnung (HeizkostenV) verteilt, die CO2-Kosten nach dem Kohlendioxidkostenaufteilungsgesetz (CO2KostAufG). ${isEg ? "" : "Außerdem enthält sie Ihren Anteil an Wasser/Abwasser und Allgemeinstrom, die über die Zähler des EG laufen. "}Die Einzelheiten der Berechnung entnehmen Sie den folgenden Seiten.`, { gap:5 });

  // Ergebnisübersicht
  font(9, "bold", K.black); doc.text("Ihre Abrechnung im Überblick", L, y); y += 2;
  table({
    head:[["", { content:"EUR", styles:{ halign:"right" } }]],
    columnStyles:{ 1:{ halign:"right", cellWidth:35 } },
    totals:[2, 4],
    body:[
      ["Kosten für Heizung und Warmwasser", N(u.gas)],
      ["Anteil CO2-Kosten (Mieteranteil)", N(u.co2)],
      [B("Ihre Heizkosten"), B(num(u.total))],
      ["abzüglich geleistete Vorauszahlungen", N(-u.prepay)],
      [B(due ? "Nachzahlung zu Ihren Lasten" : "Guthaben zu Ihren Gunsten", { fontSize:9.5 }), B(num(Math.abs(u.balance)), { fontSize:9.5 })],
    ],
  });
  // doppelte Linie unter dem Endbetrag
  doc.setDrawColor(K.black); doc.setLineWidth(0.25);
  doc.line(RGT - 35, y - 3, RGT, y - 3); doc.line(RGT - 35, y - 2.4, RGT, y - 2.4);
  y += 3;

  if (due) {
    para(`Bitte überweisen Sie den Betrag von ${eur(u.balance)} innerhalb von 30 Tagen nach Zugang dieser Abrechnung unter Angabe des Verwendungszwecks „Heizkosten ${v.period || ""} ${unit}“ auf folgendes Konto:`, { gap:1.5 });
    y += 2.5; font(9, "normal", K.grey); doc.text("IBAN", L, y); put(iban, L + 14, 9, "bold", "left", K.black); y += 6;
  } else if (u.balance < 0) {
    para(`Das Guthaben von ${eur(-u.balance)} wird Ihnen innerhalb von 30 Tagen nach Zugang dieser Abrechnung erstattet.`, { gap:4 });
  } else y += 2;

  if (!isEg) {
    font(9, "bold", K.black); doc.text("Wasser/Abwasser und Allgemeinstrom", L, y); y += 2;
    table({
      head:[["", { content:"EUR", styles:{ halign:"right" } }]],
      columnStyles:{ 1:{ halign:"right", cellWidth:35 } },
      totals:[2],
      body:[
        ["Ihr Anteil Wasser/Abwasser", N(og.water)],
        ["Ihr Anteil Allgemeinstrom (Heizungsstrom und Beleuchtung)", N(og.el)],
        [B("Erstattung an das EG", { fontSize:9.5 }), B(num(og.total), { fontSize:9.5 })],
      ],
    });
    doc.setDrawColor(K.black); doc.setLineWidth(0.25);
    doc.line(RGT - 35, y - 3, RGT, y - 3); doc.line(RGT - 35, y - 2.4, RGT, y - 2.4);
    y += 3;
    const toEg = sg.refundTo.filter(x => x.amount > 0);
    para(toEg.length > 1
      ? `Diese Kosten hat das EG vorgelegt. Bitte erstatten Sie innerhalb von 30 Tagen ${toEg.map(x => `${eur(x.amount)} an ${egName(x.seg)}`).join(" und ")} (nach gemeinsamen Tagen aufgeteilt). Die Berechnung finden Sie in Abschnitt 7.`
      : `Diese Kosten hat das EG vorgelegt. Bitte erstatten Sie ${toEg.length && toEg[0].seg.n > 1 ? egName(toEg[0].seg) : "dem EG"} ${eur(og.total)} innerhalb von 30 Tagen. Die Berechnung finden Sie in Abschnitt 7.`, { gap:4 });
  }
  para("Die Rechnungen und Ablesebelege können Sie nach vorheriger Terminabsprache einsehen. Einwendungen gegen diese Abrechnung teilen Sie bitte spätestens bis zum Ablauf des zwölften Monats nach Zugang mit (§ 556 Abs. 3 BGB).", { gap:6 });
  para("Mit freundlichen Grüßen", { gap:9 });
  y -= 2; put(lName, L, 9, "normal", "left", K.black); y += 6;
  para(`Anlagen: Kostenaufstellung und Verteilung, CO2-Kostenaufteilung, Verbrauchsinformationen${isEg ? "" : ", Wasser/Abwasser und Allgemeinstrom"}`, { size:7.5, gray:K.grey });

  // ================= Seite 2: Kostenaufstellung =================
  doc.addPage(); y = TOP;
  font(11, "bold", K.black); doc.text("Kostenaufstellung und Verteilung", L, y); y += 3;
  kv([["Nutzer", tenant], ["Nutzeinheit", `${unit} / ${u.floor}`], ["Abrechnungszeitraum", periodCell], ...(multi ? [["Nutzungszeitraum", usePeriod]] : [])], 40);

  const co2Given = v.co2Cost > 0 && v.co2Kg > 0;
  if (!co2Given) missing.add("CO2-Kosten und CO2-Ausstoß laut Gasrechnung");
  const phR = label => ({ content:`[${label}]`, styles:{ ...PH, halign:"right" } });

  band("1  Gesamtkosten der Heizungs- und Warmwasseranlage", 45);
  table({
    head:[["Kostenart", { content:"EUR", styles:{ halign:"right" } }]],
    columnStyles:{ 1:{ halign:"right", cellWidth:35 } },
    totals:[2],
    body:[
      ["Brennstoffkosten Erdgas laut Rechnung (einschließlich CO2-Kosten)", N(v.gasCost)],
      ["abzüglich CO2-Kosten (gesonderte Aufteilung, Abschnitt 4)", co2Given ? N(-v.co2Cost) : phR("CO2-Kosten")],
      [B("Zu verteilende Kosten"), B(num(r.netGas))],
    ],
  });
  kv([["Brennstoffverbrauch Erdgas", numCell("gasKwh", x => `${num(x, 0)} kWh`, "Gasverbrauch laut Rechnung (kWh)")],
      ["Abgegebene Wärme (Wärmemengenzähler)", `${num(r.delivered, 0)} kWh`]]);

  band("2  Aufteilung auf Heizung und Warmwasser (§ 9 HeizkostenV)", 40);
  para("Die auf die Warmwasserbereitung entfallende Wärmemenge wird mit einem Wärmemengenzähler gemessen.", { size:8, gray:K.grey, gap:1 });
  table({
    head:[["", { content:"kWh", styles:{ halign:"right" } }, { content:"Anteil %", styles:{ halign:"right" } }, { content:"EUR", styles:{ halign:"right" } }]],
    columnStyles:{ 1:{ halign:"right", cellWidth:28 }, 2:{ halign:"right", cellWidth:24 }, 3:{ halign:"right", cellWidth:35 } },
    totals:[2],
    body:[
      ["Heizung", N(r.heatTotal, 0), N(share(r.heatTotal, r.delivered) * 100), N(r.heatPool)],
      ["Warmwasser", N(v.wwHeatTotal, 0), N(share(v.wwHeatTotal, r.delivered) * 100), N(r.wwPool)],
      [B("Summe"), B(num(r.delivered, 0)), B("100,00"), B(num(r.netGas))],
    ],
  });

  band("3  Verteilung auf Ihre Nutzeinheit (§§ 7, 8 HeizkostenV)", 58);
  const up = (pool, units) => (units > 0 ? N(pool / units, 6) : "-");
  table({
    styles:{ font:"helvetica", fontSize:7.8, cellPadding:{ top:1.25, bottom:1.25, left:1.3, right:1.3 }, textColor:K.text, lineWidth:0 },
    head:[["Kostenart", "Gesamtkosten EUR", "Schlüssel", "Gesamteinheiten", "EUR je Einheit", multi ? "Einheiten Wohnung" : "Ihre Einheiten", multi ? "Anteil Wohnung EUR" : "Ihr Anteil EUR"]
      .map((h, i) => ({ content:h, styles:{ halign:i === 0 || i === 2 ? "left" : "right" } }))],
    columnStyles:{ 1:{ halign:"right" }, 3:{ halign:"right" }, 4:{ halign:"right" }, 5:{ halign:"right" }, 6:{ halign:"right" } },
    totals:[4],
    body:[
      ["Heizung Grundkosten 30 %", N(r.heatBasePool), "m² Wohnfläche", N(r.totalArea), up(r.heatBasePool, r.totalArea), N(u.area), N(flat.heatBase)],
      ["Heizung Verbrauchskosten 70 %", N(r.heatUsePool), "kWh Wärme", N(r.heatTotal, 0), up(r.heatUsePool, r.heatTotal), N(flat.heat, 0), N(flat.heatUse)],
      ["Warmwasser Grundkosten 30 %", N(r.wwBasePool), "m² Wohnfläche", N(r.totalArea), up(r.wwBasePool, r.totalArea), N(u.area), N(flat.wwBase)],
      ["Warmwasser Verbrauchskosten 70 %", N(r.wwUsePool), "m³ Warmwasser", N(r.wwM3, 3), up(r.wwUsePool, r.wwM3), N(flat.ww, 3), N(flat.wwUse)],
      [{ content:multi ? `Kosten der Wohnung ${unit} für Heizung und Warmwasser` : "Ihre Kosten für Heizung und Warmwasser", colSpan:6, styles:{ fontStyle:"bold" } }, B(num(flat.gas), { halign:"right" })],
    ],
  });
  if (multi) {
    para("Formel: Gesamtkosten × Anteil % ÷ Gesamteinheiten = EUR je Einheit; EUR je Einheit × Einheiten = Anteil.", { size:7.3, gray:K.grey });
    band("3a  Aufteilung bei Nutzerwechsel (§ 9b HeizkostenV)", 62);
    para("Die Verbrauchskosten werden nach der Zwischenablesung am Tag des Wechsels verteilt, die Grundkosten der Heizung nach Gradtagszahlen und die Grundkosten des Warmwassers nach Tagen.", { size:8, gray:K.grey, gap:1 });
    table({
      styles:{ font:"helvetica", fontSize:7.8, cellPadding:{ top:1.25, bottom:1.25, left:1.3, right:1.3 }, textColor:K.text, lineWidth:0 },
      head:[["Kostenart", "Kosten Wohnung EUR", "Aufteilung nach", "Wohnung gesamt", "Ihr Zeitraum", "Ihr Anteil EUR"]
        .map((h, i) => ({ content:h, styles:{ halign:i === 0 || i === 2 ? "left" : "right" } }))],
      columnStyles:{ 1:{ halign:"right" }, 3:{ halign:"right" }, 4:{ halign:"right" }, 5:{ halign:"right" } },
      totals:[4],
      body:[
        ["Heizung Grundkosten", N(flat.heatBase), "Gradtagszahlen", S(`${num(t.periodGt, 1)} ‰`), S(`${num(sg.gtVal, 1)} ‰`), N(u.heatBase)],
        ["Heizung Verbrauchskosten", N(flat.heatUse), "Zwischenablesung", S(`${num(flat.heat, 0)} kWh`), S(`${num(u.heat, 0)} kWh`), N(u.heatUse)],
        ["Warmwasser Grundkosten", N(flat.wwBase), "Tage", S(`${t.periodDays} Tage`), S(`${sg.days} Tage`), N(u.wwBase)],
        ["Warmwasser Verbrauchskosten", N(flat.wwUse), "Zwischenablesung", S(`${num(flat.ww, 3)} m³`), S(`${num(u.ww, 3)} m³`), N(u.wwUse)],
        [{ content:"Ihre Kosten für Heizung und Warmwasser", colSpan:5, styles:{ fontStyle:"bold" } }, B(num(u.gas), { halign:"right" })],
      ],
    });
    para(`Gradtagszahlen je Monat (Jahr = 1000 Promille): Jan 170, Feb 150, Mär 130, Apr 80, Mai 40, Jun-Aug zusammen 40, Sep 30, Okt 80, Nov 120, Dez 160; angebrochene Monate tageweise. Ihr Nutzungszeitraum ${usePeriod}.`, { size:7.3, gray:K.grey });
  }
  para("Formel: Gesamtkosten × Anteil % ÷ Gesamteinheiten = EUR je Einheit; EUR je Einheit × Ihre Einheiten = Ihr Anteil. Verbrauchswerte = Endstand abzüglich Anfangsstand im Abrechnungszeitraum.", { size:7.3, gray:K.grey });

  // ================= Seite 3: CO2 und Verbrauchsinformationen =================
  doc.addPage(); y = TOP;
  band("4  Aufteilung der CO2-Kosten (CO2KostAufG)", 58);
  table({
    head:[["", { content:"Wert", styles:{ halign:"right" } }]],
    columnStyles:{ 1:{ halign:"right", cellWidth:45 } },
    totals:[7],
    body:[
      ["CO2-Ausstoß des Gebäudes laut Brennstoffrechnung", co2Given ? S(`${num(v.co2Kg, 0)} kg`) : phR("CO2-Ausstoß")],
      ["CO2-Kosten laut Brennstoffrechnung", co2Given ? S(`${num(v.co2Cost)} EUR`) : phR("CO2-Kosten")],
      [S(`CO2-Ausstoß je m² Wohnfläche und Jahr (${num(v.co2Kg, 0)} kg ÷ ${num(r.totalArea)} m² × 12 ÷ ${num(v.billingMonths, 0)} Monate)`), S(`${num(r.specCo2)} kg/m²/a`)],
      ["Einstufung nach Anlage zum CO2KostAufG", S(r.stage.label)],
      ["Anteil Vermieter / Mieter", S(`${num(r.stage.landlord * 100, 0)} % / ${num(r.stage.tenant * 100, 0)} %`)],
      ["vom Vermieter getragen", S(`${num(r.co2Landlord)} EUR`)],
      ["von den Mietern zu tragen", S(`${num(r.co2Tenant)} EUR`)],
      [B(`Ihr Anteil (nach Wärmeverbrauch ${num(u.ds * 100)} %)`), B(`${num(u.co2)} EUR`, { halign:"right" })],
    ],
  });

  band("5  Verbrauchsinformationen (§ 6a HeizkostenV)", 52);
  const prevGiven = given(u.prevId), prev = v[u.prevId];
  table({
    head:[["", { content:"Wert", styles:{ halign:"right" } }]],
    columnStyles:{ 1:{ halign:"right", cellWidth:45 } },
    body:[
      [`Ihr Wärmeverbrauch Heizung und Warmwasser im ${multi ? "Nutzungszeitraum" : "Abrechnungszeitraum"}`, S(`${num(u.kwh, 0)} kWh`)],
      ["Ihr Wärmeverbrauch je m² Wohnfläche", S(`${num(share(u.kwh, u.area), 1)} kWh/m²`)],
      ["Ihr Wärmeverbrauch im Vorjahreszeitraum", multi ? "entfällt (Nutzerwechsel)" : (c => isMissing(c) ? { ...c, styles:{ ...PH, halign:"right" } } : c)(numCell(u.prevId, x => `${num(x, 0)} kWh`))],
      ["Veränderung gegenüber dem Vorjahr", !multi && prevGiven && prev > 0 ? S(`${u.kwh >= prev ? "+" : ""}${num((u.kwh / prev - 1) * 100, 1)} %`) : "-"],
      [multi ? "Durchschnitt aller Nutzer im Gebäude je m² (auf Ihren Zeitraum umgerechnet nach Gradtagszahlen)" : "Durchschnittsverbrauch aller Nutzer im Gebäude je m²",
        S(`${num(share(r.dEg + r.dOg, r.totalArea) * (multi ? sg.share.gt : 1), 1)} kWh/m²`)],
      ["Eingesetzter Energieträger / Brennstoffmix", "Erdgas 100 %"],
      ["Treibhausgasemissionen Ihrer Nutzeinheit (anteilig)", co2Given ? S(`${num(v.co2Kg * u.ds, 0)} kg CO2`) : phR("CO2-Ausstoß")],
    ],
  });
  font(8, "bold", K.black); ensure(32); doc.text("Steuern, Abgaben und Zölle in den Brennstoffkosten (Gebäude)", L, y + 1); y += 2.5;
  const taxCell = (id, label) => (c => isMissing(c) ? { ...c, styles:{ ...PH, halign:"right" } } : c)(numCell(id, x => num(x), label));
  table({
    head:[["", { content:"EUR", styles:{ halign:"right" } }]],
    columnStyles:{ 1:{ halign:"right", cellWidth:45 } },
    body:[
      ["Umsatzsteuer", taxCell("gasVat", "Umsatzsteuer laut Gasrechnung")],
      ["Energiesteuer", taxCell("gasEnergyTax", "Energiesteuer laut Gasrechnung")],
      ["CO2-Preis nach Brennstoffemissionshandelsgesetz (BEHG)", co2Given ? N(v.co2Cost) : phR("CO2-Kosten")],
    ],
  });
  para("Vorjahreswerte sind nicht witterungsbereinigt. Der Wärmeverbrauch für Warmwasser ist Ihnen anteilig nach Ihrem Warmwasserverbrauch zugeordnet.", { size:7.3, gray:K.grey, gap:3 });

  band("6  Informationen und Kontakte", 28);
  kv([
    ["Energieberatung", "Verbraucherzentrale Energieberatung, www.verbraucherzentrale-energieberatung.de"],
    ["Energieagentur", "Deutsche Energie-Agentur (dena), www.dena.de"],
    ["Streitbeilegung", "Universalschlichtungsstelle des Bundes, Zentrum für Schlichtung e. V., Straßburger Straße 8, 77694 Kehl am Rhein, www.verbraucher-schlichter.de"],
  ], 40);

  if (isEg) {
    band("Anlage  Wasser/Abwasser und Allgemeinstrom (nicht Teil der Heizkostenabrechnung)", 62);
    para(`Diese Kosten laufen über die Zähler des EG. Das EG legt sie vor, das OG erstattet seinen Anteil.${multi ? " Ihr Anteil und die Erstattung beziehen sich auf Ihren Nutzungszeitraum." : ""}`, { size:8, gray:K.grey, gap:1 });
    const from = sg.refundFrom.filter(x => x.amount > 0);
    const refundSum = r2(from.reduce((a, x) => a + x.amount, 0));
    table({
      head:[["Position", { content:"EUR", styles:{ halign:"right" } }]],
      columnStyles:{ 1:{ halign:"right", cellWidth:30 } },
      totals:[3, 4 + from.length],
      body:[
        ["Ihr Anteil Wasser/Abwasser", N(sg.water)],
        [S(`Ihr Anteil Heizungsstrom (${num(r.heatKwh, 1)} kWh × ${num(sg.ds * 100)} % nach Wärme)`), N(sg.elHeat)],
        [S(`Ihr Anteil Beleuchtung (${num(r.restKwh, 1)} kWh × 50 %${dayPct})`), N(sg.light)],
        [B("Ihr Anteil gesamt"), B(num(sg.util))],
        ...from.map(x => [S(`Erstattung vom OG${x.seg.n > 1 ? ` - ${x.seg.name} (${fmtDate(x.seg.from)} - ${fmtDate(x.seg.to)})` : ""}`), N(x.amount)]),
        [B("Erstattung vom OG gesamt"), B(num(refundSum))],
      ],
    });
  } else {
    band("7  Wasser/Abwasser und Allgemeinstrom (Erstattung an das EG)", 80);
    para("Kaltwasser für Heizung und Warmwasser sowie der Allgemeinstrom laufen über die Zähler des EG. Warmwasser wird nach Verbrauch geteilt, das Nachfüllen des Heizkreises je zur Hälfte. Der Heizungsstrom wird nach Wärmeverbrauch verteilt, die Beleuchtung je zur Hälfte.", { size:8, gray:K.grey, gap:1 });
    table({
      head:[["Position", "Berechnung", { content:"EUR", styles:{ halign:"right" } }]],
      columnStyles:{ 0:{ cellWidth:52 }, 2:{ halign:"right", cellWidth:28 } },
      totals:[4, 7, 8],
      body:[
        ...og.rows.map(([a, c, x]) => [S(a), S(c), N(x)]),
        [B("Summe Wasser/Abwasser"), "", B(num(og.water))],
        ...og.elRows.map(([a, c, x]) => [S(a), S(c), N(x)]),
        [B("Summe Allgemeinstrom"), "", B(num(og.el))],
        [B("Erstattung an das EG"), "", B(num(og.total))],
      ],
    });
    kv([["Grundlage", S(`Zwischenzähler Kaltwasser ${num(v.feedWater, 3)} m³, davon Warmwasser EG/OG ${num(r.wwM3, 3)} m³ und Nachfüllung ${num(r.refill, 3)} m³; Allgemeinstromzähler ${num(v.electricityTotal, 1)} kWh, davon Heizung ${num(r.heatKwh, 1)} kWh`)]], 30);
  }

  // ================= Entwurfs-Hinweis, Falzmarken, Fußzeile =================
  const pages = doc.getNumberOfPages();
  if (missing.size) {
    doc.setPage(1);
    font(7, "normal", RED);
    let list = doc.splitTextToSize(S([...missing].join(" · ")), W - 4);
    if (list.length > 1) list = [list[0].replace(/\s*\S*$/, " …")];
    doc.setDrawColor(...RED); doc.setLineWidth(0.3);
    doc.rect(L, entwurfY - 4, W, 8.5, "S");
    font(7.5, "bold", RED);
    doc.text("ENTWURF - fehlende Angaben sind rot markiert:", L + 2, entwurfY - 0.5);
    font(7, "normal", RED);
    doc.text(list, L + 2, entwurfY + 3);
  }
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (missing.size) {
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity:0.06 }));
      font(80, "bold", K.black);
      doc.text("ENTWURF", 45, 215, { angle:35 });
      doc.restoreGraphicsState();
    }
    // Falz- und Lochmarken (DIN 5008)
    doc.setDrawColor(K.rule); doc.setLineWidth(0.2);
    doc.line(4, 105, 8, 105); doc.line(4, 148.5, 7, 148.5); doc.line(4, 210, 8, 210);
    // Fußzeile
    if (i > 1) {   // Kopf der Folgeseiten
      font(7.5, "normal", K.grey);
      doc.text(S(`Heizkostenabrechnung ${v.period || ""} · Nutzeinheit ${unit}`), L, 20);
      doc.text(S(plain(tenant)), RGT, 20, { align:"right" });
      doc.setDrawColor(K.rule); doc.setLineWidth(0.1); doc.line(L, 22, RGT, 22);
    }
    doc.setDrawColor(K.rule); doc.setLineWidth(0.1); doc.line(L, 280, RGT, 280);
    font(6.8, "normal", K.grey);
    doc.text(S([plain(lName), plain(lAddr), "IBAN " + plain(iban)].join("  ·  ")), L, 284);
    doc.text(`Seite ${i} von ${pages}`, RGT, 284, { align:"right" });
  }
  return { doc, missing: missing.size };
}
