// Eingabefelder und Wizard-Schritte (Datenmodell, ohne DOM)

// ---------- Mieterwechsel ----------
export const MAX_TENANTS = 3;
export const changed = (v, u) => v.changeMode === "both" || v.changeMode === u;
export const tenantCount = (v, u) => (changed(v, u) ? (v[u + "Count"] === "3" ? 3 : 2) : 1);
export const ordinal = i => ["", "1. Mieter", "2. Mieter", "3. Mieter"][i];

// Felder je Wohnung: Anzahl Mieter, dann je Mieter Name, Auszug, Zwischenablesung, Vorauszahlungen
export function tenantSets(u) {
  const U = u.toUpperCase(), id = (i, k) => `${u}T${i}${k}`;
  const sets = [{ legend:`${U}: Anzahl Mieter im Abrechnungszeitraum`, show:v => changed(v, u), fields:[
    { id:u + "Count", label:"Anzahl Mieter", full:`Anzahl Mieter ${U}`, text:true, value:"2",
      options:[["2", "2 Mieter (ein Wechsel)"], ["3", "3 Mieter (zwei Wechsel)"]],
      help:"Leerstand zwischen zwei Mietern als eigenen „Mieter“ mit dem Namen „Leerstand (Vermieter)“ erfassen." },
  ]}];
  for (let i = 1; i <= MAX_TENANTS; i++) {
    const active = v => changed(v, u) && i <= tenantCount(v, u);
    const notLast = v => changed(v, u) && i < tenantCount(v, u);
    const who = `${U}, ${ordinal(i)}`;
    sets.push({ legend:`${U} – ${ordinal(i)}`, show:active, info:id(i, "Info"), fields:[
      { id:id(i, "Name"), label:"Name", full:`${who}: Name`, text:true, req:1, show:active },
      { id:id(i, "Out"), label:"Auszug am", full:`${who}: Auszugsdatum`, text:true, ph:"30.06.2026", req:1, show:notLast,
        help:"Letzter Tag der Mietzeit (TT.MM.JJJJ). Der nächste Mieter zieht am Folgetag ein." },
      { id:id(i, "Heat"), label:"Wärme Heizung bis Auszug", full:`${who}: Wärme Heizung`, unit:"kWh", ph:"3100", req:1, show:notLast,
        help:i === 1 ? "Zwischenablesung: Verbrauch vom Beginn des Zeitraums bis zum Auszug." : "Zwischenablesung: Verbrauch vom Einzug bis zum Auszug." },
      { id:id(i, "Ww"), label:"Warmwasser bis Auszug", full:`${who}: Warmwasser`, unit:"m³", ph:"14", req:1, show:notLast },
      { id:id(i, "Prepay"), label:"Gas-Vorauszahlungen", full:`${who}: Gas-Vorauszahlungen`, unit:"€", ph:"450,00", show:active,
        help:"Summe der Abschläge dieses Mieters an den Vermieter." },
    ]});
  }
  return sets;
}

// Wizard-Schritte: jeder Schritt besteht aus Abschnitten (sets), EG/OG stehen immer nebeneinander.
export const groups = [
  { title:"Wohnungen", intro:"Grunddaten der beiden Wohnungen und der Abrechnungszeitraum.",
    sets:[
      { legend:"Mieter im Abrechnungszeitraum", fields:[
        { id:"changeMode", label:"Gab es im Abrechnungszeitraum einen Mieterwechsel (Ein- oder Auszug)?", full:"Mieterwechsel", text:true, value:"none",
          options:[["none", "Nein – beide Parteien waren den ganzen Abrechnungszeitraum da"], ["eg", "Ja, im EG"], ["og", "Ja, im OG"], ["both", "Ja, im EG und im OG"]],
          help:"Abgerechnet wird trotzdem erst nach Ende des Abrechnungszeitraums – dann für jeden Mieter getrennt." },
      ]},
      { legend:"Abrechnungszeitraum", note:"Die Dauer wird für die CO₂-Stufe auf 12 Monate hochgerechnet. Beginn und Ende im Format TT.MM.JJJJ – bei einem Mieterwechsel erforderlich.", fields:[
        { id:"period", label:"Bezeichnung", text:true, ph:"2026", help:"Optional, nur zur Beschriftung." },
        { id:"billingMonths", label:"Dauer", unit:"Monate", value:"12", req:1 },
        { id:"periodFrom", label:"Beginn", full:"Beginn des Abrechnungszeitraums", text:true, value:"[01.01.2026]" },
        { id:"periodTo", label:"Ende", full:"Ende des Abrechnungszeitraums", text:true, value:"[31.12.2026]" },
      ]},
      { legend:"Wohnfläche", note:"Laut Mietvertrag. Bestimmt die Grundkosten (30 %).", fields:[
        { id:"areaEg", label:"EG", full:"Wohnfläche EG", unit:"m²", value:"78", req:1 },
        { id:"areaOg", label:"OG", full:"Wohnfläche OG", unit:"m²", value:"78", req:1 },
      ]},
  ]},
  { title:"Gas", intro:"Angaben aus der Gasrechnung des Vermieters und die Abschläge der beiden Wohnungen.",
    sets:[
      { legend:"Gasrechnung", fields:[
        { id:"gasCost", label:"Gaskosten gesamt", unit:"€", ph:"1800,00", req:1, help:"Rechnungsbetrag inklusive CO₂-Kosten." },
      ]},
      { legend:"CO₂-Angaben auf der Gasrechnung", note:"Die CO₂-Kosten werden herausgerechnet und nach CO₂-Kostenaufteilungsgesetz zwischen Vermieter und Mietern geteilt. Leer lassen, wenn nicht ausgewiesen.", fields:[
        { id:"co2Cost", label:"CO₂-Kosten", unit:"€", ph:"145,00" },
        { id:"co2Kg", label:"CO₂-Ausstoß", unit:"kg", ph:"3200" },
      ]},
      { legend:"Gas-Vorauszahlungen im Jahr", note:"Summe der Abschläge an den Vermieter. Bei einem Mieterwechsel werden sie je Mieter im Schritt „Mieterwechsel“ erfasst.", fields:[
        { id:"gasPrepayEg", label:"EG", full:"Gas-Vorauszahlung EG", unit:"€", ph:"900,00", show:v => !changed(v, "eg") },
        { id:"gasPrepayOg", label:"OG", full:"Gas-Vorauszahlung OG", unit:"€", ph:"900,00", show:v => !changed(v, "og") },
      ]},
  ]},
  { title:"Wärme & Warmwasser", intro:"Verbrauch im Abrechnungszeitraum (Endstand minus Anfangsstand), nicht der Zählerstand.",
    sets:[
      { legend:"Heizung: Wärmemengenzähler", note:"Verteilung der Heizkosten: 30 % nach Fläche, 70 % nach diesem Verbrauch.", fields:[
        { id:"heatEg", label:"EG", full:"Wärmemenge Heizung EG", unit:"kWh", ph:"7200", req:1 },
        { id:"heatOg", label:"OG", full:"Wärmemenge Heizung OG", unit:"kWh", ph:"7600", req:1 },
      ]},
      { legend:"Warmwasser: Wärmemengenzähler", note:"Gesamte Wärme für die Warmwasserbereitung. Bestimmt, welcher Teil der Gaskosten auf Warmwasser entfällt.", fields:[
        { id:"wwHeatTotal", label:"Gesamt", full:"Wärmemenge Warmwasser", unit:"kWh", ph:"2600", req:1 },
      ]},
      { legend:"Warmwasser: Wasserzähler", note:"Verteilung der Warmwasserkosten: 30 % nach Fläche, 70 % nach diesem Verbrauch.", fields:[
        { id:"wwEg", label:"EG", full:"Warmwasser EG", unit:"m³", ph:"32", req:1 },
        { id:"wwOg", label:"OG", full:"Warmwasser OG", unit:"m³", ph:"28", req:1 },
      ]},
  ]},
  { title:"Wasser", intro:"Das Kaltwasser für Heizung und Warmwasser läuft über den Wasserzähler des EG. Das EG bezahlt es zunächst, das OG erstattet seinen Anteil.",
    sets:[
      { legend:"Zwischenzähler Kaltwasser", note:"Warmwasser wird nach Verbrauch geteilt, der Rest (z. B. Nachfüllen des Heizkreises) 50/50.", fields:[
        { id:"feedWater", label:"Verbrauch", full:"Zwischenzähler Kaltwasser", unit:"m³", ph:"63", req:1 },
      ]},
      { legend:"Preise", note:"Laut Wasserrechnung bzw. Gebührenbescheid. Abwasser wird auf die gesamte Menge berechnet.", fields:[
        { id:"freshPrice", label:"Frischwasser", full:"Frischwasserpreis", unit:"€/m³", ph:"2,30", req:1 },
        { id:"wastePrice", label:"Abwasser", full:"Abwasserpreis", unit:"€/m³", ph:"3,10", req:1 },
      ]},
  ]},
  { title:"Strom", intro:"Der Allgemeinstrom läuft über den Zähler des EG. Er enthält die Heizung (Brenner, Pumpe, Regelung) und die Beleuchtung.",
    sets:[
      { legend:"Verbrauch im Abrechnungszeitraum", note:"Der Heizungsstrom wird nach Wärme verteilt, die Beleuchtung 50/50.", fields:[
        { id:"electricityTotal", label:"Allgemeinstromzähler", unit:"kWh", ph:"176", req:1, help:"Gemessen, inkl. Heizung." },
        { id:"heatingElectricity", label:"Heizungsstrom laut App", unit:"kWh", ph:"220", req:1, help:"0 eintragen, falls unbekannt." },
      ]},
      { legend:"Strompreis", fields:[
        { id:"electricityPrice", label:"Preis je kWh", full:"Strompreis", unit:"€/kWh", ph:"0,36", req:1, help:"Brutto, laut Stromrechnung." },
      ]},
      { legend:"Prüfung Heizungsstrom", check:true, fields:[
        { id:"lightShare", label:"Mindestanteil Beleuchtung", unit:"%", value:"10", req:1, help:"Wird nicht der Heizung zugerechnet." },
      ]},
  ]},
  { title:"Mieterwechsel", cond:v => v.changeMode !== "none",
    intro:"Bei einem Mieterwechsel wird jede Wohnung auf die Mieter aufgeteilt (§ 9b HeizkostenV): Verbrauchskosten nach der Zwischenablesung am Auszugstag, Grundkosten Heizung nach Gradtagszahlen, Grundkosten Warmwasser nach Tagen. Für den letzten Mieter ergibt sich der Verbrauch aus dem Jahresverbrauch abzüglich der Vormieter.",
    sets:[...tenantSets("eg"), ...tenantSets("og")] },
  { title:"Abrechnung", intro:"Pflichtangaben für die Heizkostenabrechnung als PDF. Werte in [eckigen Klammern] sind Platzhalter: Sie erscheinen im PDF rot markiert, und das PDF trägt den Vermerk „Entwurf“, bis alles ausgefüllt ist.",
    sets:[
      { legend:"Datum", fields:[
        { id:"billDate", label:"Datum der Abrechnung", text:true, value:"[TT.MM.JJJJ]" },
      ]},
      { legend:"Vermieter", fields:[
        { id:"landlordName", label:"Name", full:"Name Vermieter", text:true, value:"[Name Vermieter]" },
        { id:"landlordAddress", label:"Anschrift", full:"Anschrift Vermieter", text:true, value:"[Straße Nr., PLZ Ort]" },
        { id:"landlordContact", label:"Telefon / E-Mail", full:"Kontakt Vermieter", text:true, value:"[Telefon / E-Mail]" },
        { id:"landlordIban", label:"IBAN für Nachzahlungen", full:"IBAN", text:true, value:"[IBAN]" },
      ]},
      { legend:"Gebäude und Mieter", fields:[
        { id:"propertyAddress", label:"Anschrift des Hauses", text:true, value:"[Straße Nr., PLZ Ort]" },
        { id:"tenantEg", label:"Mieter EG", full:"Name Mieter EG", text:true, value:"[Name Mieter EG]", show:v => !changed(v, "eg") },
        { id:"tenantOg", label:"Mieter OG", full:"Name Mieter OG", text:true, value:"[Name Mieter OG]", show:v => !changed(v, "og") },
      ]},
      { legend:"Weitere Angaben der Gasrechnung (§ 6a HeizkostenV)", note:"Leer gelassene Felder erscheinen im PDF als fehlende Angabe.", fields:[
        { id:"gasKwh", label:"Gasverbrauch", unit:"kWh", ph:"9500" },
        { id:"gasVat", label:"Enthaltene Umsatzsteuer", full:"Umsatzsteuer Gas", unit:"€", ph:"287,00" },
        { id:"gasEnergyTax", label:"Enthaltene Energiesteuer", full:"Energiesteuer Gas", unit:"€", ph:"52,00" },
      ]},
      { legend:"Vorjahresverbrauch Heizung + Warmwasser (§ 6a HeizkostenV)", note:"Aus der Vorjahresabrechnung, für den Pflichtvergleich. Entfällt für Wohnungen mit Mieterwechsel.", fields:[
        { id:"prevEg", label:"EG", full:"Vorjahresverbrauch EG", unit:"kWh", ph:"9800", show:v => !changed(v, "eg") },
        { id:"prevOg", label:"OG", full:"Vorjahresverbrauch OG", unit:"kWh", ph:"10100", show:v => !changed(v, "og") },
      ]},
  ]},
];
groups.forEach(g => g.fields = g.sets.flatMap(s => s.fields));
export const allFields = groups.flatMap(g => g.fields);
export const inputIds = allFields.map(f => f.id);
export const textIds = new Set(allFields.filter(f => f.text).map(f => f.id));
export const labelOf = Object.fromEntries(allFields.map(f => [f.id, f.full ?? f.label]));
export const RESULT_STEP = groups.length;

// ---------- Sichtbarkeit (Mieterwechsel blendet Felder und einen Schritt ein/aus) ----------
export const fieldById = Object.fromEntries(allFields.map(f => [f.id, f]));
export const setOf = {};
groups.forEach(g => g.sets.forEach(st => st.fields.forEach(f => (setOf[f.id] = st))));
export const isShown = (id, v) => {
  const f = fieldById[id], st = setOf[id];
  return (!f.show || f.show(v)) && (!st.show || st.show(v));
};
export const isActive = (i, v) => i >= groups.length || !groups[i].cond || groups[i].cond(v);
