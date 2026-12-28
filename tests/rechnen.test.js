// Stoffeinträge in diesen Tests sind frei erfunden (UN 99xx) und dienen nur der Prüfung der Programmlogik.
import test from "node:test"; import assert from "node:assert/strict";
import { Dez, parseZahl, parseDatum } from "../js/dezimal.js";
import { mengenstufe, hauptklasse } from "../js/regeln.js";
import { auswerten, punkte, mehrjahre } from "../js/auswertung.js";
import { bestaetige, geschaeftsjahr } from "../js/pruefung.js";
import { leseCSV, ausRohwerten, stofflisteAus, rateZuordnung, LISTENFELDER, normVerkehr } from "../js/tabelle.js";
import { positionenAus, richtungAus } from "../js/ki.js";
import { berichtBloecke, HINWEIS_C, alsHtml } from "../js/bericht.js";
import { prozent } from "../js/diagramme.js";
const L = (v, ausgabe, von, bis, ein, ueb) => ({ id: v + ausgabe, vorschrift: v, ausgabe, von, bis, uebergangBis: ueb || "", datei: "test.csv", eintraege: ein });
const E = (un, klasse, vg, bk = "2", x = {}) => ({ un, name: "Teststoff " + un, klasse, code: "", vg, bk, hinweis: "", fundstelle: "Zeile 1", ...x });
const ein = [E("9901", "3", "II"), E("9902", "8", "II"), E("9902", "8", "III", "3"), E("9903", "2", "", "2"), E("9904", "3", "I", "1")];
const listen = [L("ADR", "2025", "2025-01-01", "2026-12-31", ein, "2027-06-30"), L("IMDG", "2025", "2025-01-01", "2026-12-31", ein), L("IATA", "2025", "2025-01-01", "2025-12-31", ein)];
const kunde = { id: "k", name: "Muster GmbH", gjBeginnMonat: 1 }; let n = 0;
const pos = o => ({ id: "p" + ++n, lfd: n, kundeId: "k", jahr: 2025, datum: "2025-03-01", belegnr: "B" + n, richtung: "versendet", verkehr: ["ADR"], un: "9901", benennung: "Teststoff", klasse: "3", vg: "II", menge: "1000", einheit: "kg", mengenart: "netto", dichte: "", art: "regulaer", befoerderungseinheit: "", stoff: {}, hinweise: [], quelle: {}, ...o });
const aw = (...p) => auswerten({ kunde, jahr: 2025, positionen: p, listen });
const gr = a => a.offen[0]?.e.gruende.map(g => g.text).join(" ");

test("Abnahme 1: 5,000 t und 5,001 t", () => {
  assert.equal(aw(pos({ menge: "5000" })).stufe.text, "bis 5 t"); assert.equal(aw(pos({ menge: "5001" })).stufe.text, "mehr als 5 bis 50 t");
  for (const [t, s] of [["50", "mehr als 5 bis 50 t"], ["50.000001", "mehr als 50 bis 1.000 t"], ["1000", "mehr als 50 bis 1.000 t"], ["1000.001", "mehr als 1.000 t"]]) assert.equal(mengenstufe(Dez.von(t)).text, s);
});
test("Abnahme 2: 2.500 kg versendet + 1.500 kg empfangen = 4,000 t", () => { const g = aw(pos({ menge: "2500" }), pos({ menge: "1500", richtung: "empfangen" })).regulaer.a.gesamt; assert.deepEqual([g.versendet.de(), g.empfangen.de(), g.summe.de()], ["2,500", "1,500", "4,000"]); });
test("Abnahme 3: 200 Liter ohne Dichte bleibt offen", () => {
  const a = aw(pos({ menge: "200", einheit: "l" })); assert.equal(a.offen.length, 1); assert.match(gr(a), /ohne belegte Dichte – kann ich nicht nachschlagen – bitte prüfen/); assert.equal(a.regulaer.a.gesamt.summe.de(), "0,000"); assert.throws(() => bestaetige(a.offen[0].p, a.offen[0].e));
  assert.equal(aw(pos({ menge: "200", einheit: "l", dichte: "0.789" })).regulaer.a.gesamt.summe.deVoll(), "0,1578");
});
test("Abnahme 4: unbekannte UN-Nummer, keine Klasse erfunden", () => { const a = aw(pos({ un: "9999", klasse: "" })); assert.equal(a.offen.length, 1); assert.equal(a.offen[0].e.klasse, ""); assert.match(gr(a), /kann ich nicht nachschlagen – bitte prüfen/); assert.equal(a.regulaer.a.anzahl, 0); });
test("Abnahme 5: LQ, EQ, 1.1.3.6 nur in Abschnitt C", () => {
  const b = pos({ menge: "3000" }), vor = aw(b), nach = aw(b, pos({ menge: "700", art: "LQ" }), pos({ menge: "20", art: "EQ" }), pos({ menge: "300", art: "1136" }));
  assert.equal(nach.regulaer.a.gesamt.summe.de(), vor.regulaer.a.gesamt.summe.de()); assert.equal(nach.regulaer.b.ADR.gesamt.summe.de(), "3,000"); assert.equal(nach.stufe.t.de(), "3,000");
  assert.deepEqual(["LQ", "EQ", "1136"].map(x => nach.sonder[x].a.gesamt.summe.de()), ["0,700", "0,020", "0,300"]); assert.equal(nach.stufe.tMitC.de(), "4,020");
});
test("Abnahme 6: Straße und See", () => { const a = aw(pos({ menge: "2000", verkehr: ["ADR", "IMDG"] })); assert.equal(a.regulaer.b.ADR.gesamt.summe.de(), "2,000"); assert.equal(a.regulaer.b.IMDG.gesamt.summe.de(), "2,000"); assert.equal(a.regulaer.a.gesamt.summe.de(), "2,000"); assert.equal(a.stufe.t.de(), "2,000"); });

test("Luftverkehr getrennt, kombinierte Sendung zählt", () => { const a = aw(pos({ verkehr: ["IATA"] }), pos({ verkehr: ["ADR", "IATA"], menge: "500" })); assert.deepEqual([a.stufe.t.de(), a.stufe.luft.de(), a.stufe.luftKombiniert.de()], ["0,500", "1,000", "0,500"]); });
test("fehlende Liste, abweichende Klasse, Mehrfacheinträge, Doppelte", () => {
  { const l = listen.filter(x => x.vorschrift === "IMDG"), f = o => auswerten({ kunde, jahr: 2025, positionen: [pos({ klasse: "", ...o })], listen: l }); assert.match(gr(f({ verkehr: ["RID"] })), /Keine Stoffliste ADR/); assert.equal(f({ verkehr: ["RID"] }).offen[0].e.klasse, ""); assert.equal(f({ verkehr: ["IMDG"] }).ok[0].e.klasse, "3"); }
  assert.match(gr(aw(pos({ klasse: "8" }))), /weicht/); assert.match(aw(pos({ un: "9902", klasse: "8", vg: "" })).ok[0].e.info.join(), /2 Einträge.*Verpackungsgruppe nicht eindeutig/); assert.equal(aw(pos({ un: "9902", klasse: "8", vg: "III" })).ok.length, 1);
  const d = aw(pos({ belegnr: "X" }), pos({ belegnr: "X" })); assert.equal(d.alle.length, 2); assert.equal(d.offen.length, 1); assert.match(gr(d), /doppelter Beleg/);
  assert.ok(aw(pos({}), pos({ mengenart: "brutto" })).regulaer.a.mischung);
});
test("Bestätigung gilt nur für den bestätigten Stand", () => { const p = pos({ mengenart: "" }); let a = aw(p); assert.equal(a.offen.length, 1); bestaetige(p, a.offen[0].e); assert.equal(aw(p).ok.length, 1); p.menge = "9"; assert.equal(aw(p).offen.length, 1); });
test("Ausgabe nach Beförderungsdatum", () => { const p = pos({ datum: "2027-02-01", jahr: 2027 }), neu = L("ADR", "2027", "2027-01-01", "2028-12-31", [E("9901", "8", "II")]); const a = auswerten({ kunde, jahr: 2027, positionen: [p], listen: [...listen, neu] }); assert.match(gr(a), /mehrere Ausgaben/); p.stoff = { ADR: { listeId: "ADR2025" } }; assert.equal(auswerten({ kunde, jahr: 2027, positionen: [p], listen: [...listen, neu] }).ok.length, 1); });
test("Punkte 1.1.3.6", () => {
  const q = o => pos({ befoerderungseinheit: "HU-1", ...o }), r = (...p) => punkte(aw(...p).alle)[0];
  assert.equal(r(q({ menge: "333" })).ok, true); assert.equal(r(q({ menge: "334" })).ok, false);
  const g = r(q({ menge: "300" }), q({ menge: "20", un: "9904", vg: "I" })); assert.equal(g.summe.deVoll(), "1.900"); assert.equal(g.ok, false); assert.equal(r(q({ mengenart: "brutto" })).ok, null);
});
test("Frist und Geschäftsjahr", () => { assert.equal(aw().frist, "2026-06-30"); const k = { ...kunde, gjBeginnMonat: 7 }; assert.deepEqual(geschaeftsjahr(k, 2025), { von: "2024-07-01", bis: "2025-06-30", name: "2024/2025" }); assert.equal(auswerten({ kunde: k, jahr: 2025, positionen: [], listen }).frist, "2025-12-31"); });
test("Zahlen, Datum, Klassen", () => {
  assert.equal(parseZahl("1.234,567").wert, "1234.567"); assert.equal(parseZahl("1.234").wert, "1234"); assert.equal(parseZahl("1.234", "auto").mehrdeutig, true); assert.equal(parseZahl("1,234.5", "en").wert, "1234.5"); assert.equal(parseZahl("ca. 5").wert, null); assert.equal(parseZahl(0.1 + 0.2).wert.length > 0, true);
  assert.equal(parseDatum("28.05.2026"), "2026-05-28"); assert.ok(!parseDatum("31.02.2025")); assert.equal(hauptklasse("4.1"), "4.1"); assert.ok(!hauptklasse("33")); assert.equal(hauptklasse("1.4S"), "1");
  assert.equal([..."1234567890"].reduce(s => s.plus("0.1"), Dez.NULL).deVoll(), "1"); assert.equal(prozent(Dez.von("1"), Dez.von("3")), "33,3"); assert.equal(Dez.von("5.0004").de(), "5,000");
  assert.deepEqual(normVerkehr("Straße/See"), ["ADR", "IMDG"]);
});
test("CSV: Zeichensatz, Anführungszeichen, Zeilennummern", () => { const z = leseCSV(Uint8Array.from(Buffer.from('UN;Stoff;Menge\n1;"a;b\nc";1\n2;L\xf6sung;2', "latin1")).buffer)[0].zeilen; assert.equal(z[1].werte[1], "a;b\nc"); assert.equal(z[2].werte[1], "Lösung"); assert.equal(z[2].nr, 4); });
test("Unlesbares wird leer und gelb", () => { const p = ausRohwerten({ un: "UN 9901", menge: "146", einheit: "kg/l", datum: "Mai", richtung: "?" }); assert.equal(p.einheit, ""); assert.equal(p.einheitRoh, "kg/l"); assert.equal(p.datum, ""); assert.equal(p.hinweise.length, 2); assert.equal(ausRohwerten({ menge: "1.250,5 kg" }).menge, "1250.5"); });
test("Stoffliste: unlesbare Zeilen werden gemeldet", () => { const r = stofflisteAus([{ nr: 2, werte: ["9901", "A", "3", "II"] }, { nr: 3, werte: ["", "B", "", ""] }], rateZuordnung(["UN-Nummer", "Benennung", "Klasse", "Verpackungsgruppe"], LISTENFELDER)); assert.equal(r.eintraege.length, 1); assert.equal(r.verworfen.length, 1); });
test("KI-Ergebnis startet immer offen", () => {
  const k = { seite: 1, zitat: "z", belegnummer: "1", befoerderungsdatum: "01.03.2025", absender: "Muster GmbH & Co. KG", empfaenger: "Andere AG", verkehrstraeger: "ADR", un_nummer: "UN 9901", benennung: "T", klasse: "3", verpackungsgruppe: "II", menge: "10", einheit: "kg", mengenart: "netto", dichte: "", befoerderungsart: "", fahrzeug: "", unsicher: [] };
  const p = { ...pos({}), ...positionenAus({ positionen: [k] }, { kunde })[0] }; assert.equal(p.richtung, "versendet"); const a = aw(p); assert.equal(a.offen.length, 1); assert.match(gr(a), /KI ausgelesen/); bestaetige(p, a.offen[0].e); assert.equal(aw(p).ok.length, 1);
  assert.equal(richtungAus({ name: "Muster GmbH" }, "Mustermann AG", "X"), "");
});
test("Bericht: leere Pflichtfelder gelb, Hinweis C zweimal", () => {
  const a = aw(pos({}), pos({ un: "9999" })), t = alsHtml(berichtBloecke({ a, bericht: {}, profil: null, belege: new Map(), bilder: [] }), s => String(s));
  assert.ok((t.match(/<mark>\[ERGÄNZEN:/g) || []).length >= 7); assert.equal(t.split(HINWEIS_C).length - 1, 2); assert.match(t, /1 offene Position nicht in den Summen/);
});
test("Mehrjahresvergleich mit Nutzereingabe", () => { const j = mehrjahre({ kunde: { ...kunde, historie: [{ jahr: 2024, klasse: "gesamt", t: "12.5" }] }, positionen: [pos({})], listen, bis: 2025 }); assert.deepEqual(j.map(x => [x.jahr, x.gesamt.de(), x.eingabe]), [[2024, "12,500", true], [2025, "1,000", false]]); });
test("Klassen in der Reihenfolge des ADR", async () => { const { KLASSENLISTE } = await import("../js/regeln.js"); assert.equal(KLASSENLISTE.join(), "1,2,3,4.1,4.2,4.3,5.1,5.2,6.1,6.2,7,8,9"); });
test("Ergänzung aus der Stoffliste: gekennzeichnet, Beleg bleibt unverändert", () => {
  let p = pos({ klasse: "", vg: "", benennung: "" }), a = aw(p), e = a.ok[0].e;
  assert.deepEqual([e.klasse, e.vg, e.benennung], ["3", "II", "Teststoff 9901"]); assert.equal(e.ergaenzt.klasse.quelle, "ADR 2025, Tabelle A"); assert.equal(e.ergaenzt.klasse.fundstelle, "Zeile 1"); assert.deepEqual([p.klasse, p.vg, p.benennung], ["", "", ""]);
  assert.deepEqual(aw(pos({})).ok[0].e.ergaenzt, {});
  // mehrere Einträge: gemeinsame Klasse steht fest, Verpackungsgruppe nicht; Tonnen je Klasse zählen, Hinweis bleibt
  a = aw(pos({ un: "9902", klasse: "", vg: "" })); e = a.ok[0].e; assert.deepEqual([e.klasse, e.vg], ["8", ""]); assert.match(e.info.join(), /2 Einträge/); assert.equal(a.regulaer.a.gesamt.summe.de(), "1,000");
  // Sonderhinweis in einem der möglichen Einträge: Auswahl bleibt nötig
  a = auswerten({ kunde, jahr: 2025, positionen: [pos({ un: "9906", klasse: "", vg: "" })], listen: [L("ADR", "2025", "2025-01-01", "2026-12-31", [E("9906", "3", "II"), E("9906", "3", "III", "3", { hinweis: "BEFÖRDERUNG VERBOTEN" })])] }); assert.match(gr(a), /bitte auswählen/);
  // verschiedene Klassen: nichts ergänzen
  const l2 = [L("ADR", "2025", "2025-01-01", "2026-12-31", [E("9905", "3", "II"), E("9905", "8", "II")])]; a = auswerten({ kunde, jahr: 2025, positionen: [pos({ un: "9905", klasse: "", vg: "" })], listen: l2 }); assert.equal(a.offen[0].e.klasse, ""); assert.match(gr(a), /Klasse nicht belegt/);
  // Beleg widerspricht der Liste: nichts ergänzen
  a = aw(pos({ klasse: "8", vg: "", benennung: "" })); assert.deepEqual(a.offen[0].e.ergaenzt, {});
  // unlesbare Belegangabe wird nicht überdeckt
  a = aw(pos({ vg: "", hinweise: [{ code: "unlesbar:vg", text: "VG unlesbar" }] })); assert.equal(a.offen[0].e.ergaenzt.vg, undefined);
});
test("Jahresliste ohne Datum: automatisch geprüft, Datum wird nicht erfunden", async () => {
  const z = o => pos({ datum: "", belegnr: "", klasse: "", quelle: { belegId: "J", zeile: 2 }, herkunft: {}, ...o });
  let a = aw(z({}), z({ un: "9902", vg: "III", benennung: "Anders" })); assert.equal(a.ok.length, 2); assert.equal(a.alle[0].p.datum, ""); assert.equal(a.ok[0].e.klasse, "3"); assert.match(a.ok[0].e.info.join(), /Geschäftsjahr 2025/);
  // fehlende Richtung und Einheit bleiben offen, Klasse wird trotzdem ergänzt
  a = aw(z({ richtung: "", einheit: "" })); assert.equal(a.offen[0].e.klasse, "3"); assert.match(gr(a), /versendet oder empfangen/); assert.match(gr(a), /Einheit fehlt/); assert.doesNotMatch(gr(a), /datum|Klasse/);
  // hat die Datei Datumsangaben, ist ein einzelnes fehlendes Datum ein Fehler
  a = aw(z({}), pos({ quelle: { belegId: "J", zeile: 3 }, herkunft: { datum: "Beleg" } })); assert.match(gr(a), /datum fehlt/);
  a = aw(z({ hinweise: [{ code: "unlesbar:datum", text: "Datum unlesbar" }] })); assert.match(gr(a), /datum fehlt/);
  // von Hand erfasst: Datum bleibt Pflicht
  assert.match(gr(aw(z({ quelle: {} }))), /datum fehlt/);
  // Geschäftsjahr über zwei Ausgaben: gleiche Einträge ok, abweichende offen, Lücke offen
  const l27 = k => L("ADR", "2027", "2027-01-01", "2028-12-31", [E("9901", k, "II")]), k7 = { ...kunde, gjBeginnMonat: 7 }, f = l => auswerten({ kunde: k7, jahr: 2027, positionen: [z({ jahr: 2027 })], listen: l });
  assert.equal(f([listen[0], l27("3")]).ok.length, 1); assert.match(gr(f([listen[0], l27("8")])), /mehrere Ausgaben/); assert.match(gr(f([listen[0]])), /nicht vollständig/);
  // gleiche Menge, anderes Produkt: nicht doppelt; gleiches Produkt: doppelt
  assert.equal(aw(z({ benennung: "A" }), z({ benennung: "B" })).duplikate.size, 0); assert.equal(aw(z({ benennung: "A" }), z({ benennung: "A" })).duplikate.size, 1);
});
test("Einheit und Mengenart aus der Spaltenüberschrift", async () => {
  const { einheitAusKopf: h, mengenartAusKopf: m } = await import("../js/tabelle.js");
  assert.deepEqual(["Menge (kg)", "Nettogewicht in t", "Menge [l]", "Gewicht kg", "Menge", "Nettogewicht", "Gesamt"].map(h), ["kg", "t", "l", "kg", "", "", ""]);
  assert.deepEqual(["Nettogewicht", "Brutto kg", "Netto/Brutto", "Menge"].map(m), ["netto", "brutto", "", ""]);
});
test("PDF: Tabelle, Fließtext und Unklares", async () => {
  const { zeilenAus, tabelleAus, unAngaben, mengeAus, trenneZelle } = await import("../js/pdf.js");
  const seite = (z, n = 1, scan = false) => ({ seite: n, scan, zeilen: zeilenAus(z.flatMap((l, y) => l.map(([x, t, w]) => ({ t, x, y: 20 + y * 12, w: w || t.length * 5, h: 9 })))) }), kopf = [[10, "UN-Nr."], [60, "Benennung"], [250, "Klasse"], [300, "VG"], [330, "Nettogewicht (kg)"]];
  const werte = r => r.blatt.zeilen.slice(1).map(z => z.werte.map(w => w || "").join(";"));
  let r = tabelleAus([seite([kopf, [[10, "9901"], [60, "STOFF EINS"], [265, "3"], [302, "II"], [380, "1.000,5"]], [[60, "mit Zusatz"]], [[10, "9902"], [60, "STOFF ZWEI"], [265, "8"], [302, "III"], [390, "20,0"]], [[60, "Gesamt"], [380, "1.020,5"]]]), seite([[[10, "9903"], [60, "STOFF DREI"], [265, "2"], [390, "5,5"]]], 2)]);
  assert.deepEqual(werte(r), ["9901;STOFF EINS mit Zusatz;3;II;1.000,5", "9902;STOFF ZWEI;8;III;20,0", "9903;STOFF DREI;2;;5,5"]); assert.equal(r.format, "de"); assert.ok(r.lesbar); assert.equal(r.blatt.zeilen[3].seite, 2); assert.ok(r.blatt.zeilen.slice(1).every(z => !z.hinweise.length));
  // verschmolzene Zellen: eindeutig → getrennt, sonst Hinweis
  r = tabelleAus([seite([kopf, [[35, "9901 STOFF EINS", 90], [265, "3"], [302, "II"], [390, "7,5"]], [[60, "STOFF X 3 b II", 260], [390, "9,5"]]])]);
  assert.equal(werte(r)[0], "9901;STOFF EINS;3;II;7,5"); assert.equal(r.blatt.zeilen[1].hinweise.length, 0);
  assert.deepEqual(trenneZelle("9901 STOFF 3 II", ["un", "benennung", "klasse", "vg"]), ["9901", "STOFF", "3", "II"]); assert.equal(trenneZelle("STOFF ABC", ["benennung", undefined]), null);
  // Fließtext nach 5.4.1.1.1
  assert.deepEqual(unAngaben("UN 9901 STOFF, N.A.G. (A, B), 6.1 (3), II, (D/E)").map(({ un, benennung, klasse, vg }) => [un, benennung, klasse, vg]), [["9901", "STOFF, N.A.G. (A, B)", "6.1 (3)", "II"]]);
  assert.equal(unAngaben("UN 9901 LÖSUNG, 3 % Säure")[0].klasse, "");
  assert.equal(mengeAus("200 kg netto 220 kg brutto").menge, "200 kg"); assert.deepEqual(mengeAus("netto 200 kg brutto 220 kg"), { menge: "200 kg", mengenart: "netto", unsicher: false }); assert.ok(mengeAus("100 l 118 kg").mehrere); assert.ok(mengeAus("4 Kanister 80 kg").unsicher); assert.ok(mengeAus("4 x 20 kg netto").unsicher); assert.equal(mengeAus("(D/E) 80 kg").unsicher, false);
  r = tabelleAus([seite([[[10, "Lieferschein Nr. 123456"]], [[10, "Versanddatum 03.02.2025"]], [[10, "Absender: Muster GmbH"]], [[10, "UN 9901 STOFF, 3, II, (D/E), 50 kg netto"]], [[10, "Beförderung nach 1.1.3.6 ADR"]]])]); const z = r.blatt.zeilen[1];
  assert.deepEqual([z.kopf.belegnr, z.kopf.datum, z.kopf.absender, z.kopf.art], ["123456", "2025-02-03", "Muster GmbH", "1.1.3.6"]); assert.ok(z.einzelbeleg);
  // zwei verschiedene Datumsangaben: keine wählen; UN-Nummer ohne Position wird gemeldet; Bildseite gemeldet
  r = tabelleAus([seite([[[10, "Versanddatum 03.02.2025"]], [[10, "Lieferdatum 05.02.2025"]], kopf, [[10, "9901"], [60, "STOFF"], [265, "3"], [302, "II"], [390, "1,5"]], [[10, "UN 9904 siehe Anlage"]]]), seite([], 2)]); assert.equal(r.blatt.zeilen[1].kopf.datum, ""); assert.ok(r.blatt.zeilen[1].kopf.datumMehrfach); assert.match(r.warnungen.join(), /Seite 2/);
});
test("Klasse von Hand gesetzt: Abweichung bleibt offen, nach Bestätigung überall gleich gezählt", () => {
  const p = pos({ klasse: "8", herkunft: { klasse: "Eingabe" } }); let a = aw(p); assert.match(gr(a), /Klasse 8 \(Eingabe\) weicht von ADR 2025 ab \(Klasse 3\)/);
  bestaetige(p, a.offen[0].e); a = aw(p); assert.deepEqual([a.regulaer.a.klassen.map(k => k.klasse), a.regulaer.b.ADR.klassen.map(k => k.klasse)], [["8"], ["8"]]);
});
test("Klasse nach ADR gilt für alle Verkehrsträger", () => {
  let a = aw(pos({ verkehr: ["ADR", "RID", "ADN"], klasse: "" }), pos({ verkehr: ["RID"], klasse: "", un: "9902", vg: "III" })); assert.equal(a.ok.length, 2);
  assert.deepEqual(a.ok[0].e.klasseJe, { ADR: "3", RID: "3", ADN: "3" }); assert.deepEqual(a.ok[1].e.klasseJe, { RID: "8" }); assert.equal(a.ok[1].e.ergaenzt.klasse.quelle, "ADR 2025, Tabelle A");
  assert.ok(a.ausgaben.every(x => x.liste || x.basis)); assert.equal(a.regulaer.b.RID.gesamt.summe.de(), "2,000");
  // Verpackungsgruppe wird nicht auf andere Verkehrsträger übertragen
  assert.equal(aw(pos({ verkehr: ["RID"], klasse: "", vg: "" })).ok[0].e.vg, "");
  // andere Liste nennt andere Klasse: ADR gilt, Hinweis ohne offene Position
  const l = [listen[0], L("IMDG", "2025", "2025-01-01", "2026-12-31", [E("9901", "8", "II")])]; a = auswerten({ kunde, jahr: 2025, positionen: [pos({ verkehr: ["ADR", "IMDG"], klasse: "" })], listen: l }); assert.deepEqual(a.ok[0].e.klasseJe, { ADR: "3", IMDG: "3" }); assert.match(a.ok[0].e.info.join(), /IMDG-Code 2025 nennt Klasse 8/);
  // Beleg widerspricht ADR oder UN unbekannt: bleibt offen, auch bei Seeverkehr
  assert.match(gr(aw(pos({ verkehr: ["IMDG"], klasse: "8" }))), /weicht von ADR 2025 ab/); assert.match(gr(aw(pos({ verkehr: ["RID"], un: "9999", klasse: "" }))), /UN 9999 steht nicht in der Stoffliste ADR/);
});
test("Diagrammauswahl: Nummerierung im Bericht", () => {
  const a = aw(pos({}), pos({ einheit: "" })), leer = { erstellungsdatum: "", ort: "", unfaelle: { status: "", liste: [] }, sonstiges: "", abschnitte: [], sicherung: { status: "", text: "" } }, h = bilder => alsHtml(berichtBloecke({ a, bericht: leer, profil: null, belege: new Map(), bilder }), String);
  const mit = h([{ svg: "<svg></svg>", w: 1, h: 1 }]), ohne = h([]);
  assert.match(mit, /7\.4 Diagramme/); assert.match(mit, /7\.6 Verwendete/); assert.match(mit, /in Abschnitt 7\.5 aufgeführt/);
  assert.doesNotMatch(ohne, /Diagramme/); assert.match(ohne, /7\.4 Offene/); assert.match(ohne, /7\.5 Verwendete/); assert.match(ohne, /in Abschnitt 7\.4 aufgeführt/);
});
test("Versendet inklusive empfangen: Menge zählt in beiden Spalten und in der Summe", () => {
  const a = aw(pos({ menge: "2500" }), pos({ menge: "1500", richtung: "empfangen" }), pos({ menge: "4000", richtung: "beides" }), pos({ menge: "300", richtung: "beides", art: "LQ" })), s = a.regulaer.a.gesamt; assert.equal(a.ok.length, 4);
  assert.deepEqual([s.versendet.de(), s.empfangen.de(), s.summe.de()], ["6,500", "5,500", "12,000"]); assert.equal(a.regulaer.b.ADR.gesamt.summe.de(), "12,000");
  assert.equal(a.stufe.t.de(), "12,000"); assert.equal(a.stufe.klassen.gesamt.summe.de(), "12,000"); assert.equal(a.stufe.tMitC.de(), "12,600"); assert.equal(a.sonder.LQ.a.gesamt.summe.de(), "0,600");
});
test("Textbausteine: Platzhalter, Ankreuzfelder, Bestätigung", async () => {
  const b = await import("../js/bausteine.js"), w = { Firma: "Test GmbH", Jahr: "2025" };
  assert.equal(b.einsetzen("{Firma} {Jahr} {Ort}", w), "Test GmbH 2025 [ERGÄNZEN: PLZ und Ort des Kunden]");
  const t = "Start {Firma}\n- eins\n- zwei [ERGÄNZEN: Datum]\nStraße: [x] Stück [ ] Tank\nSee: [ ] Stück [ ] Tank\n[ ] Absender\n[X] Empfänger", bl = b.bloecke(t, w);
  assert.deepEqual(bl.map(x => x.typ), ["p", "liste", "tab", "tab"]); assert.equal(bl[1].punkte[1][1].gelb, true); assert.deepEqual(bl[2].zeilen.map(z => z.map(c => c.t ?? c)), [["Straße", "X", "–"], ["See", "–", "–"]]); assert.deepEqual(bl[3].zeilen.map(z => z[1].t), ["–", "X"]);
  assert.deepEqual(b.felder(t).map(x => x.name), ["Straße – Stück", "Straße – Tank", "See – Stück", "See – Tank", "Absender", "Empfänger"]); assert.equal(b.felder(b.umschalten(t, 4))[4].an, true); assert.equal(b.umschalten(b.umschalten(t, 1), 1), t);
  const x = { id: "a", titel: "T", text: "Text", ort: "1" }; assert.equal(b.lies(b.schreibe([x]))[0].pruefen, true); assert.throws(() => b.lies('{"format":"gefahrgut-jahresbericht"}'), /Sicherung/); assert.throws(() => b.lies("x"), /nicht lesbar/);
  assert.deepEqual([b.mische([x], [{ ...x, text: "neu" }, { ...x, id: "b" }], false)].map(m => [m.dazu, m.ersetzt, m.liste[0].text])[0], [1, 0, "Text"]); assert.equal(b.mische([x], [{ ...x, text: "neu" }], true).liste[0].text, "neu");
  const h = o => alsHtml(berichtBloecke({ a: aw(pos({})), bericht: { erstellungsdatum: "", ort: "", unfaelle: {}, sonstiges: "", sicherung: {}, abschnitte: [{ titel: "Eigenes", text: "für {Jahr} und {Folgejahr}", ort: "5", pruefen: true, ...o }] }, profil: null, belege: new Map(), bilder: [] }), String);
  assert.match(h({}), /<mark>\[BITTE PRÜFEN: Dieser Text ist für 2025/); assert.match(h({ geprueft: true }), /für 2025 und 2026/); assert.doesNotMatch(h({ geprueft: true }), /noch nicht bestätigt/); assert.doesNotMatch(h({}), /ERGÄNZEN: sonstige/); assert.match(h({ ort: "1" }), /ERGÄNZEN: sonstige/);
  assert.ok(h({ ort: "1" }).indexOf("Eigenes") < h({ ort: "1" }).indexOf("2. Art der"));
});
