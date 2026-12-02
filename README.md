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
    lib/
      dates.js               Datum: parsen, formatieren, Tage zählen
      numbers.js             Anteile, Rundung auf Cent, Beträge aufteilen, Zahleneingaben
      format.js              Anzeigeformate (€, %, Zahlen), HTML-Escaping, Platzhalter
    model/                   reine Logik ohne DOM
      units.js               EG/OG, Feldnamen je Wohnung und Mieter, Mieterwechsel ja/nein
      steps.js               Wizard-Schritte, Abschnitte und Felder
      building.js            Aufteilung des Gebäudes (30/70, CO2KostAufG, Wasser, Strom)
      tenancy.js             Mieterwechsel: Mietzeiten, Gradtagszahlen, Anteile je Mieter
      validate.js            Plausibilitätsprüfung
    ui/
      date-input.js          Datumsfelder: Kalender-Button, Schnelleingabe
      dom.js                 Formular auslesen, Statusmeldung
      form.js                Formular erzeugen, Felder ein-/ausblenden
      power-check.js         Prüfung Heizungsstrom
      results.js             Ergebnisseite
      storage.js             Speichern im Browser
      wizard.js              Schritte, Fehleranzeige, Ereignisse
    pdf/
      loader.js              lädt jsPDF 4.2.1 + jspdf-autotable 5.0.9 bei Bedarf
      writer.js              Layout-Bausteine (Abschnittsbalken, Tabellen, Platzhalter)
      statement.js           Inhalt der Heizkostenabrechnung
      export.js              PDF erzeugen und herunterladen
```

Die JavaScript-Dateien sind ES-Module. Sie laufen nur über einen Webserver (GitHub Pages oder lokal z. B. `python3 -m http.server`), nicht per Doppelklick als `file://`.

Die Berechnung ersetzt keine Rechts- oder Steuerberatung.
