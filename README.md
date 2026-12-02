# Heizkosten- und Nebenkostenrechner EG/OG

Statische Web-App zur Aufteilung von Gas-, CO₂-, Wasser- und Stromkosten zwischen zwei Wohnungen (EG/OG) mit zentraler Gasheizung, inklusive unterjährigem Mieterwechsel (§ 9b HeizkostenV) und Heizkostenabrechnung als PDF.

Live: https://matthias-info.github.io/teinenkamp/rechner.html

## Struktur

```
rechner.html                 Seite (nur Markup)
assets/
  css/rechner.css            Gestaltung
  js/
    main.js                  Einstieg
    lib/format.js            Zahlen, Datum, Rundung, Aufteilen von Beträgen
    model/fields.js          Eingabefelder und Wizard-Schritte
    model/calc.js            Aufteilung des Gebäudes (30/70, CO2KostAufG, Wasser, Strom)
    model/tenants.js         Mieterwechsel: Zeiträume, Gradtagszahlen, Anteile je Mieter
    model/validate.js        Plausibilitätsprüfung
    ui/dom.js                Werte aus dem Formular lesen, Statusmeldung
    ui/form.js               Formular erzeugen, Felder ein-/ausblenden
    ui/results.js            Ergebnisseite
    ui/wizard.js             Schritte, Fehleranzeige, Speichern, Ereignisse
    pdf/abrechnung.js        PDF-Abrechnung (jsPDF 4.2.1 + jspdf-autotable 5.0.9, lädt bei Bedarf von jsDelivr)
```

Die JavaScript-Dateien sind ES-Module. Sie laufen nur über einen Webserver (GitHub Pages oder lokal z. B. `python3 -m http.server`), nicht per Doppelklick als `file://`.

Die Berechnung ersetzt keine Rechts- oder Steuerberatung.
