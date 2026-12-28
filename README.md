# Gefahrgut-Jahresbericht GbV

Web-App für den Jahresbericht des Gefahrgutbeauftragten nach § 8 Abs. 5 GbV. Läuft im Browser auf iPhone, iPad und Mac, nach dem ersten Laden offline. Alle Daten liegen im Browser des Geräts (IndexedDB).

## Bereitstellen
Statische Dateien ohne Build-Schritt. Bereitstellung über GitHub Pages aus dem Branch `main` (Ordner `/`); jeder andere HTTPS-Webspace geht ebenso. HTTPS ist für den Offline-Betrieb nötig. Lokal: `npm start`, dann http://localhost:8080.

## Grundsätze
- Nur Daten aus Belegen, importierten Stofflisten oder Eingaben. Nicht Belegbares ist gelb („kann ich nicht nachschlagen – bitte prüfen“) und zählt erst nach Bestätigung.
- PDF mit Textebene liest `js/pdf.js` auf dem Gerät. Nur Scans und Fotos gehen nach Bestätigung an die KI.
- Die KI schreibt nur ab. Gerechnet wird in `js/dezimal.js`, `js/pruefung.js`, `js/auswertung.js` mit exakter Dezimalrechnung.
- Der API-Schlüssel liegt getrennt im Browser und ist nie in Sicherung oder Export.
- Stofflisten, Regelwerke, Belege und Sicherungen gehören nicht in dieses Repository.

## Stofflisten
CSV oder Excel mit mindestens UN-Nummer und Klasse, dazu Benennung, Klassifizierungscode, Verpackungsgruppe, Beförderungskategorie, Hinweis, Fundstelle.

## Entwicklung
Tests: `npm test`. Bei jeder Änderung an Dateien `VERSION` in `sw.js` erhöhen und neue Dateien dort eintragen.

Bibliotheken in `vendor/`: Anthropic SDK, docx, ExcelJS, pdfmake, pdf.js (Lizenzen der jeweiligen Projekte).
