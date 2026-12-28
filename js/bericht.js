// Jahresbericht: ein neutrales Blockmodell, daraus Vorschau, Word und PDF. So sind alle Ausgaben inhaltsgleich.
import { Dez, datumDe, datumPlus } from "./dezimal.js";
import { RICHTUNGEN, KLASSEN, KLASSENLISTE, MODI, VERKEHR, ARTEN, STUFEN, mengenstufe, MENGENARTEN } from "./regeln.js";
import { docxLib, pdfMake, excelJS } from "./laden.js";
import { alsPng } from "./diagramme.js";
import * as bau from "./bausteine.js";
import { geschaeftsjahr } from "./pruefung.js";

export const HINWEIS_C = "Mengen in LQ (begrenzte Mengen), EQ (freigestellte Mengen) und nach 1.1.3.6 ADR sind hier NICHT enthalten. Sie stehen gesondert in Abschnitt C.";
const r = (t, o = {}) => ({ t, ...o }), g = t => r(t, { gelb: true });
export const fehlt = x => g(`[ERGÄNZEN: ${x}]`);
const pflicht = (w, x) => String(w ?? "").trim() ? r(String(w).trim()) : fehlt(x);
const P = (...runs) => ({ typ: "p", runs: runs.map(x => typeof x === "string" ? r(x) : x) });
const H = (ebene, text) => ({ typ: "h", ebene, text });
const Z = (t, o) => ({ t, rechts: true, ...o });
/** Anzeige mit 3 Nachkommastellen; wenn die Rundung etwas verbirgt, zusätzlich der genaue Wert */
export const tonnenText = (t, genau = false) => t.de(3) + " t" + (genau && t.s > 3 ? ` (genau ${t.deVoll()} t)` : "");

export function tabelleMatrix(m) {
  return { typ: "tab", breiten: [40, 20, 20, 20], kopf: ["Klasse", Z("versendet (t)"), Z("empfangen (t)"), Z("Summe (t)")],
    zeilen: m.klassen.length ? [...m.klassen.map(k => ["Klasse " + k.klasse, Z(k.versendet.de()), Z(k.empfangen.de()), Z(k.summe.de())]),
      ["Gesamtsumme", Z(m.gesamt.versendet.de()), Z(m.gesamt.empfangen.de()), Z(m.gesamt.summe.de())].map(c => typeof c === "string" ? { t: c, b: true } : { ...c, b: true })] : [["keine geprüften Mengen", Z("0,000"), Z("0,000"), Z("0,000")]] };
}
const mengenartZeile = m => !m.anzahl ? [] : m.mischung ? [P(g(`Achtung: In dieser Tabelle sind unterschiedliche Mengenarten gemischt (${m.mischung.join(", ")}).`))] : [P(`Mengenart: ${m.arten[0]}.`)];
export const offenSatz = a => a.offen.length ? `${a.offen.length} offene Position${a.offen.length === 1 ? "" : "en"} nicht in den Summen enthalten (geprüft: ${a.ok.length}).` : `Keine offenen Positionen (geprüft: ${a.ok.length}).`;
export const quelleText = (p, belege) => { const b = belege?.get(p.quelle?.belegId), n = b?.name || p.quelle?.datei || "Handeingabe"; return n + (p.quelle?.blatt ? `, Blatt „${p.quelle.blatt}“` : "") + (p.quelle?.zeile ? `, Zeile ${p.quelle.zeile}` : "") + (p.quelle?.seite ? `, Seite ${p.quelle.seite}` : ""); };

/** Blöcke von A und B bzw. Abschnitt C – auch für die Bildschirmanzeige */
export function bloeckeAB(bl, mitHinweis) {
  const o = [tabelleMatrix(bl.a), ...mengenartZeile(bl.a)]; if (mitHinweis) o.push(P(r(HINWEIS_C, { k: true })));
  const b = [];
  for (const m of MODI) if (bl.b[m].anzahl) b.push(H(3, VERKEHR[m].name), tabelleMatrix(bl.b[m]), ...mengenartZeile(bl.b[m]));
  if (!b.length) b.push(P("Keine geprüften Mengen vorhanden."));
  if (mitHinweis) b.push(P(r(HINWEIS_C, { k: true })));
  return { a: o, b };
}
export function berichtBloecke({ a, bericht: d, profil: pr, belege, bilder }) {
  const k = a.kunde, o = [], heute = d.erstellungsdatum;
  const adresse = [k.strasse, k.ort].filter(Boolean).join(", ");
  const w = bau.werte({ kunde: k, profil: pr, jahr: a.gj.name, folgejahr: geschaeftsjahr(k, a.jahr + 1).name });
  const eigene = ort => (d.abschnitte || []).filter(x => (x.ort || "5") === ort && (x.titel?.trim() || x.text?.trim())).flatMap(x => [H(2, x.titel || "Weitere Angabe"),
    ...(x.pruefen && !x.geprueft ? [P(g(`[BITTE PRÜFEN: Dieser Text ist für ${a.gj.name} noch nicht bestätigt.]`))] : []), ...(x.text?.trim() ? bau.bloecke(x.text, w) : [P(fehlt(x.titel || "Text"))])]);
  // Deckblatt
  o.push({ typ: "titel", zeilen: ["Jahresbericht des Gefahrgutbeauftragten", "gemäß § 8 Abs. 5 der Gefahrgutbeauftragtenverordnung", `für das Geschäftsjahr ${a.gj.name}`] });
  o.push(P(r("Unternehmen:", { b: true })), P(pflicht(k.name, "Name des Unternehmens")), P(pflicht(k.strasse, "Straße")), P(pflicht(k.ort, "PLZ und Ort")));
  o.push({ typ: "abstand" }, P(r("Gefahrgutbeauftragter:", { b: true })), P(pflicht(pr?.gbName, "Name des Gefahrgutbeauftragten")), ...[pr?.firma, pr?.strasse, pr?.ort].filter(Boolean).map(x => P(x)));
  o.push({ typ: "abstand" }, P(`Berichtszeitraum: ${datumDe(a.gj.von)} bis ${datumDe(a.gj.bis)}`), P("Erstellungsdatum: ", heute ? r(datumDe(heute)) : fehlt("Erstellungsdatum")));
  o.push({ typ: "kasten", text: "Der Unternehmer hat diesen Jahresbericht nach § 9 Abs. 3 GbV fünf Jahre nach dessen Vorlage durch den Gefahrgutbeauftragten aufzubewahren und der zuständigen Behörde auf Verlangen in Textform zur Prüfung vorzulegen." });
  if (a.offen.length) o.push(P(g(`Hinweis: ${offenSatz(a)} Sie sind in Abschnitt ${bilder?.length ? "7.5" : "7.4"} aufgeführt.`)));
  o.push({ typ: "umbruch" });
  // 1
  o.push(H(1, "1. Unternehmen, Geschäftsjahr und Gefahrgutbeauftragter"), { typ: "tab", breiten: [35, 65], kopf: null, zeilen: [
    ["Unternehmen", [pflicht(k.name, "Name des Unternehmens")]], ["Anschrift", [adresse && k.strasse && k.ort ? r(adresse) : fehlt("Anschrift")]],
    ["Geschäftsjahr", `${a.gj.name} (${datumDe(a.gj.von)} bis ${datumDe(a.gj.bis)})`],
    ["Gefahrgutbeauftragter", [pflicht(pr?.gbName, "Name des Gefahrgutbeauftragten"), r(pr?.firma ? ", " + pr.firma : "")]],
    ["Erstellungsdatum", [heute ? r(datumDe(heute)) : fehlt("Erstellungsdatum")]], ["Frist nach § 8 Abs. 5 Satz 1 GbV", datumDe(a.frist)] ] });
  if (heute && heute > a.frist) o.push(P(g(`Das Erstellungsdatum liegt nach Ablauf der Frist (${datumDe(a.frist)}).`)));
  o.push(...eigene("1"));
  // 2
  o.push(H(1, "2. Art der gefährlichen Güter nach Klassen"));
  const kl = a.regulaer.a.klassen.map(x => x.klasse), klC = a.sonderGesamt.a.klassen.map(x => x.klasse);
  o.push(kl.length ? { typ: "liste", punkte: kl.map(x => `Klasse ${x}: ${KLASSEN[x]}`) } : P("Keine geprüften regulären Beförderungen erfasst."));
  if (klC.length) o.push(P(`In LQ, EQ oder nach 1.1.3.6 ADR (Abschnitt C): Klasse ${klC.join(", ")}.`));
  o.push(P(r("Benennung der Klassen nach 2.1.1.1 ADR.", { k: true })));
  // 3
  o.push(H(1, "3. Gesamtmenge der gefährlichen Güter"));
  o.push(P("Mengenstufe nach § 8 Abs. 5 Satz 2 Nr. 2 GbV: ", r(a.stufe.text, { b: true })), P("Genaue Menge: ", r(tonnenText(a.stufe.t, true), { b: true }), " (versendete und empfangene Güter, ohne reinen Luftverkehr)"));
  o.push(P(offenSatz(a)));
  if (a.stufe.klassen.mischung) o.push(P(g(`Achtung: Die Summe enthält unterschiedliche Mengenarten (${a.stufe.klassen.mischung.join(", ")}).`)));
  const je = new Map(a.stufe.klassen.klassen.map(x => [x.klasse, x.summe]));
  o.push(H(2, "Mengenstufe je Klasse"), { typ: "tab", klein: true, breiten: [9, 41, 10, 10, 10, 10, 10], kopf: ["Klasse", "Bezeichnung", ...["keine", "bis 5 t", "> 5 bis 50 t", "> 50 bis 1.000 t", "> 1.000 t"].map(t => ({ t, mitte: true }))],
    zeilen: KLASSENLISTE.map(x => { const t = je.get(x), s = t && !t.istNull ? STUFEN.indexOf(mengenstufe(t)) : -1; return [x, KLASSEN[x], ...[-1, 0, 1, 2, 3].map(i => ({ t: i === s ? "X" : "", mitte: true, b: true }))]; }) });
  o.push(P(r("Nur reguläre Beförderungen ohne reinen Luftverkehr, nur geprüfte Positionen.", { k: true })));
  o.push(P(`Luftverkehr (nicht in die Mengenstufe eingerechnet): ${tonnenText(a.stufe.luft)}. Nach § 8 Abs. 5 Satz 3 GbV muss der Jahresbericht keine Angaben über den Luftverkehr enthalten.` + (a.stufe.luftKombiniert.istNull ? "" : ` Weitere ${tonnenText(a.stufe.luftKombiniert)} wurden sowohl im Luftverkehr als auch mit einem anderen Verkehrsträger befördert; sie sind in der Mengenstufe enthalten.`)));
  o.push(P(`Mit den Mengen aus Abschnitt C (LQ, EQ, 1.1.3.6 ADR) ergäbe sich: ${tonnenText(a.stufe.tMitC, true)}, Mengenstufe „${a.stufe.textMitC}“.`));
  o.push(P(r("Nach den RSEB (Nr. A-8/3 zu § 8 Abs. 5 GbV) müssen freigestellte Beförderungen nach § 2 Abs. 1 Nr. 4 bis 6 GbV nicht in die Gesamtmenge einbezogen werden.", { k: true })));
  // 4
  o.push(H(1, "4. Zahl und Art der Unfälle mit Unfallbericht nach 1.8.3.6 ADR/RID/ADN"));
  const u = d.unfaelle || {};
  if (u.status === "keine") o.push(P("Zahl der Unfälle: 0. Ein Unfallbericht nach Unterabschnitt 1.8.3.6 ADR/RID/ADN musste im Berichtszeitraum nicht erstellt werden."));
  else if (u.status === "ja" && u.liste?.length) o.push(P(`Zahl der Unfälle: ${u.liste.length}`), { typ: "tab", breiten: [18, 27, 55], kopf: ["Datum", "Art", "Beschreibung"], zeilen: u.liste.map(x => [[x.datum ? r(datumDe(x.datum)) : fehlt("Datum")], [pflicht(x.art, "Art des Unfalls")], x.text || "–"]) });
  else o.push(P(fehlt("Zahl und Art der Unfälle mit Unfallbericht nach 1.8.3.6 ADR/RID/ADN")));
  // 5
  o.push(H(1, "5. Sonstige Angaben zur Beurteilung der Sicherheitslage"));
  const mit5 = (d.abschnitte || []).some(x => (x.ort || "5") === "5" && x.text?.trim());
  o.push(...(String(d.sonstiges || "").trim() ? bau.bloecke(d.sonstiges, w) : mit5 ? [] : [P(fehlt("sonstige Angaben, die nach Auffassung des Gefahrgutbeauftragten für die Beurteilung der Sicherheitslage wichtig sind"))]));
  o.push(...eigene("5"));
  // 6
  o.push(H(1, "6. Beförderungen nach 1.10.3 ADR/RID/ADN oder 1.4.3 IMDG-Code"));
  const s = d.sicherung || {};
  o.push(P(s.status === "ja" ? "Das Unternehmen ist an der Beförderung gefährlicher Güter nach Abschnitt 1.10.3 ADR/RID/ADN oder 1.4.3 IMDG-Code beteiligt gewesen." : s.status === "nein" ? "Das Unternehmen ist an der Beförderung gefährlicher Güter nach Abschnitt 1.10.3 ADR/RID/ADN oder 1.4.3 IMDG-Code nicht beteiligt gewesen." : fehlt("Angabe, ob das Unternehmen an Beförderungen nach 1.10.3 ADR/RID/ADN oder 1.4.3 IMDG-Code beteiligt gewesen ist")));
  if (s.text?.trim()) o.push(...s.text.trim().split(/\n+/).map(x => P(x)));
  o.push(...eigene("6"));
  // 7
  o.push({ typ: "umbruch" }, H(1, bilder?.length ? "7. Tabellen und Diagramme" : "7. Tabellen"));
  const ab = bloeckeAB(a.regulaer, true);
  o.push(H(2, "7.1 Abschnitt A: Reguläre Beförderungen je Klasse"), ...ab.a, P(offenSatz(a)));
  const nb = a.ok.filter(x => x.p.richtung === "beides").length; if (nb) o.push(P(`Bei ${nb} geprüften Position${nb === 1 ? " wurde die Menge" : "en wurden die Mengen"} versendet und empfangen. ${nb === 1 ? "Sie ist" : "Sie sind"} in beiden Spalten und mit beiden Mengen in der Summe enthalten.`));
  o.push(H(2, "7.2 Abschnitt B: Reguläre Beförderungen je Verkehrsträger"), P("Sendungen mit mehreren Verkehrsträgern erscheinen bei jedem Verkehrsträger. In der Gesamtsumme von Abschnitt A zählen sie nur einmal."), ...ab.b);
  o.push(H(2, "7.3 Abschnitt C: LQ, EQ und 1.1.3.6 ADR"), P(offenSatz(a)));
  for (const x of ["LQ", "EQ", "1136"]) { o.push(H(3, "C – " + ARTEN[x])); if (!a.sonder[x].a.anzahl) { o.push(P("Keine geprüften Mengen vorhanden.")); continue; } const c = bloeckeAB(a.sonder[x], false); o.push(...c.a, ...c.b); }
  let nr = 4; if (bilder?.length) { o.push(H(2, `7.${nr++} Diagramme`)); for (const b of bilder) o.push({ typ: "bild", ...b }); } // ohne Diagramme rückt die Nummerierung auf
  o.push(H(2, `7.${nr++} Offene Positionen`));
  if (!a.offen.length) o.push(P("Keine offenen Positionen."));
  else o.push(P(g(offenSatz(a))), { typ: "tab", klein: true, breiten: [6, 27, 17, 14, 36], kopf: ["Nr.", "Quelle", "Position", "Menge", "Grund"], zeilen: a.offen.map(({ p, e }) => [String(p.lfd), quelleText(p, belege), `${p.belegnr || "ohne Belegnr."}, UN ${p.un || "?"}`, p.menge ? `${Dez.von(p.menge).deVoll()} ${p.einheit || p.einheitRoh || "?"}` : "–", [g(e.gruende.map(x => x.text).join("; "))]]) });
  const best = a.ok.filter(x => x.e.bestaetigt).length; if (best) o.push(P(`${best} Position${best === 1 ? " wurde" : "en wurden"} nach einem Prüfhinweis durch den Nutzer bestätigt. Einzelheiten stehen in der Excel-Rohdatendatei.`));
  const jl = a.ok.filter(x => x.e.zeitraum).length; if (jl) o.push(P(`${jl} geprüfte Position${jl === 1 ? " stammt" : "en stammen"} aus Jahreslisten ohne Einzeldatum und ${jl === 1 ? "ist" : "sind"} dem Geschäftsjahr ${a.gj.name} zugeordnet.`));
  const eg = a.ok.filter(x => Object.keys(x.e.ergaenzt).length).length; if (eg) o.push(P(`Bei ${eg} geprüften Position${eg === 1 ? "" : "en"} wurden im Beleg fehlende Angaben (Klasse, Verpackungsgruppe oder Benennung) aus der hinterlegten Stoffliste ergänzt. Einzelheiten stehen in der Excel-Rohdatendatei.`));
  o.push(H(2, `7.${nr} Verwendete Regelwerksausgaben`));
  o.push(a.ausgaben.length ? { typ: "tab", breiten: [25, 55, 20], kopf: ["Vorschrift", "Ausgabe", Z("Positionen")], zeilen: a.ausgaben.map(x => [VERKEHR[x.modus].kurz, x.liste ? `${x.liste.ausgabe} (gültig ${datumDe(x.liste.von)} bis ${datumDe(x.liste.bis)}), Datei ${x.liste.datei}` : x.basis ? `Klasse nach ADR ${x.basis.ausgabe}, Tabelle A` : [g("keine Stoffliste hinterlegt – kann ich nicht nachschlagen – bitte prüfen")], Z(String(x.anzahl))]) } : P("Keine Positionen erfasst."));
  o.push({ typ: "unterschrift", links: [d.ort ? r(d.ort + ", den " + (heute ? datumDe(heute) : "")) : fehlt("Ort"), r(pr?.gbName || ""), r("Gefahrgutbeauftragter")], rechts: [r(`Vom Jahresbericht ${a.gj.name} Kenntnis genommen:`), r(""), r("Unternehmensleitung")] });
  return o;
}
const zr = c => Array.isArray(c) ? c : typeof c === "string" ? [r(c)] : [c];

export function alsHtml(bl, esc) {
  const R = rs => rs.map(x => { let t = esc(x.t); if (x.b) t = `<strong>${t}</strong>`; if (x.k) t = `<small>${t}</small>`; return x.gelb ? `<mark>${t}</mark>` : t; }).join("");
  const td = (c, tag) => { const a = zr(c), f = Array.isArray(c) ? {} : a[0]; return `<${tag}${f.rechts ? ' class="r"' : f.mitte ? ' class="m"' : ""}>${R(a)}</${tag}>`; };
  return bl.map(b => ({
    titel: () => `<div class="b-titel">${b.zeilen.map((z, i) => `<${i ? "p" : "h1"}>${esc(z)}</${i ? "p" : "h1"}>`).join("")}</div>`, h: () => `<h${b.ebene + 1}>${esc(b.text)}</h${b.ebene + 1}>`, p: () => `<p>${R(b.runs)}</p>`,
    liste: () => `<ul>${b.punkte.map(x => `<li>${typeof x === "string" ? esc(x) : R(x)}</li>`).join("")}</ul>`, kasten: () => `<p class="kasten">${esc(b.text)}</p>`, abstand: () => "<br>", umbruch: () => '<hr class="umbruch">',
    tab: () => `<div class="scroll"><table class="daten${b.klein ? " klein" : ""}">${b.kopf ? `<thead><tr>${b.kopf.map(c => td(c, "th")).join("")}</tr></thead>` : ""}<tbody>${b.zeilen.map(z => `<tr>${z.map(c => td(c, "td")).join("")}</tr>`).join("")}</tbody></table></div>`,
    bild: () => `<div class="diagramm">${b.svg}</div>`, unterschrift: () => `<div class="unterschrift"><div>${b.links.map(x => R([x])).join("<br>")}</div><div>${b.rechts.map(x => R([x])).join("<br>")}</div></div>`
  })[b.typ]()).join("");
}
export const bilderPng = ds => Promise.all(ds.filter(d => !d.leer).map(async d => ({ svg: d.svg, w: d.w, h: d.h, png: await (await alsPng(d)).arrayBuffer() })));
const datenUrl = buf => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(new Blob([buf], { type: "image/png" })); });
const kopfDaten = async pr => { if (!pr?.kopfBild) return null; const b = await fetch(pr.kopfBild).then(x => x.arrayBuffer()), i = new Image(); i.src = pr.kopfBild; await i.decode(); return { buf: b, typ: /^data:image\/jpe?g/.test(pr.kopfBild) ? "jpg" : "png", q: i.naturalHeight / i.naturalWidth }; };
const spalten = pr => (pr?.fuss || []).filter(x => x?.trim());
const MM = 72 / 25.4;
function kopfMass(pr, k) { if (!k) return { w: 0, h: 0 }; let w = pr.kopfModus === "breit" ? 210 : 50, h = w * k.q; const m = pr.kopfModus === "breit" ? 55 : 30; if (h > m) { w *= m / h; h = m; } return { w, h }; } // mm

export async function alsPdf(bl, pr, titel) {
  const pm = await pdfMake(), k = await kopfDaten(pr), km = kopfMass(pr, k), breit = pr?.kopfModus === "breit", fs = spalten(pr);
  const R = rs => rs.map(x => ({ text: x.t, bold: x.b, fontSize: x.k ? 8.5 : undefined, background: x.gelb ? "#ffeb3b" : undefined }));
  const td = (c, kopf) => { const f = Array.isArray(c) ? {} : zr(c)[0]; return { text: R(zr(c)), alignment: f.rechts ? "right" : f.mitte ? "center" : "left", bold: kopf || undefined, fillColor: kopf ? "#e8eaed" : undefined }; };
  const inhalt = []; let umbruch = false;
  const push = x => { if (umbruch) { x.pageBreak = "before"; umbruch = false; } inhalt.push(x); };
  const bilder = await Promise.all(bl.filter(b => b.typ === "bild").map(b => datenUrl(b.png))); let bi = 0;
  for (const b of bl) ({
    titel: () => push({ stack: b.zeilen.map((t, i) => ({ text: t, fontSize: i ? 13 : 17, bold: true, alignment: "center", margin: [0, 0, 0, 8] })), margin: [0, 24, 0, 30] }),
    h: () => push({ text: b.text, bold: true, fontSize: [0, 13, 11.5, 10.5][b.ebene], margin: [0, [0, 14, 10, 8][b.ebene], 0, 5], ueberschrift: true }),
    p: () => push({ text: R(b.runs), margin: [0, 0, 0, 5] }), liste: () => push({ ul: b.punkte.map(x => typeof x === "string" ? x : { text: R(x) }), margin: [8, 0, 0, 6] }), abstand: () => push({ text: " " }), umbruch: () => { umbruch = true; },
    kasten: () => push({ table: { widths: ["*"], body: [[{ text: b.text, margin: [4, 4, 4, 4] }]] }, margin: [0, 16, 0, 12] }),
    tab: () => push({ unbreakable: b.zeilen.length < 16, fontSize: b.klein ? 8 : 9.5, margin: [0, 2, 0, 8], table: { headerRows: b.kopf ? 1 : 0, dontBreakRows: true, keepWithHeaderRows: 1, widths: b.breiten.map(x => (x * 481.9 / 100 - 9).toFixed(1) * 1), body: [...(b.kopf ? [b.kopf.map(c => td(c, true))] : []), ...b.zeilen.map(z => z.map(c => td(c)))] }, layout: { hLineWidth: () => .5, vLineWidth: () => .5, hLineColor: () => "#999", vLineColor: () => "#999" } }),
    bild: () => { const w = Math.min(481, 330 * b.w / b.h); push({ image: bilder[bi++], width: w, margin: [0, 4, 0, 10] }); },
    unterschrift: () => push({ unbreakable: true, margin: [0, 24, 0, 0], columns: [b.links, b.rechts].map(s => ({ stack: [{ text: R([s[0]]) }, { text: "\n\n\n______________________________" }, ...s.slice(1).map(x => ({ text: R([x]) }))] })) })
  })[b.typ]();
  // Überschriften (auch mehrere hintereinander) bleiben beim folgenden Absatz, Bild oder der folgenden kleinen Tabelle
  const fest = []; let kette = [];
  for (const x of inhalt) {
    if (x.ueberschrift) { if (x.pageBreak && kette.length) { fest.push(...kette); kette = []; } kette.push(x); continue; }
    if (!kette.length || (x.table && !x.unbreakable)) { fest.push(...kette, x); kette = []; continue; }
    const pb = kette[0].pageBreak; delete kette[0].pageBreak;
    fest.push({ stack: [...kette, x], unbreakable: true, ...(pb ? { pageBreak: pb } : {}) }); kette = [];
  }
  fest.push(...kette);
  const oben = Math.max(56, km.h * MM + (breit ? 18 : 30)), proZeile = Math.floor((481.9 / (fs.length || 1) - 8) / 3.7), fz = Math.max(0, ...fs.map(x => x.split("\n").reduce((n, z) => n + Math.max(1, Math.ceil(z.length / proZeile * 1.1)), 0))), unten = 42 + fz * 9.7;
  const doc = { info: { title: titel, author: pr?.gbName || "" }, language: "de-DE", pageSize: "A4", pageMargins: [56.7, oben, 56.7, unten], defaultStyle: { fontSize: 10, lineHeight: 1.15 }, images: k ? { kopf: pr.kopfBild } : {},
    header: () => !k ? null : breit ? { image: "kopf", width: km.w * MM, margin: [0, 0, 0, 0] } : { stack: [{ image: "kopf", width: km.w * MM, alignment: "right", margin: [0, 14, 56.7, 0] }] },
    footer: (s, n) => ({ margin: [56.7, 6, 56.7, 0], fontSize: 7, color: "#444", stack: [{ canvas: [{ type: "line", x1: 0, y1: 0, x2: 481.9, y2: 0, lineWidth: .5, lineColor: "#999" }], margin: [0, 0, 0, 3] }, ...(fs.length ? [{ columns: fs.map(x => ({ text: x, width: "*" })), columnGap: 8 }] : []), { text: `Seite ${s} von ${n}`, alignment: "right" }] }),
    content: fest };
  const p = pm.createPdf(doc);
  return p.getBlob.length ? new Promise(ok => p.getBlob(ok)) : p.getBlob();
}
export async function alsWord(bl, pr, titel) {
  const D = await docxLib(), k = await kopfDaten(pr), km = kopfMass(pr, k), breit = pr?.kopfModus === "breit", fs = spalten(pr), W = 9638, tw = mm => Math.round(mm * 56.7), px = mm => Math.round(mm * 96 / 25.4);
  const R = (rs, o = {}) => rs.map(x => new D.TextRun({ text: x.t, bold: x.b || o.b, size: x.k ? 17 : o.size, highlight: x.gelb ? "yellow" : undefined }));
  const abs = (kinder, o = {}) => new D.Paragraph({ spacing: { after: 100 }, ...o, children: kinder });
  const linie = { style: D.BorderStyle.SINGLE, size: 4, color: "999999" }, ohne = { style: D.BorderStyle.NONE, size: 0, color: "FFFFFF" }, ohneAlle = { top: ohne, bottom: ohne, left: ohne, right: ohne, insideHorizontal: ohne, insideVertical: ohne };
  const tabelle = (breiten, zeilen, o = {}) => new D.Table({ width: { size: W, type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED, columnWidths: breiten, borders: o.borders || { top: linie, bottom: linie, left: linie, right: linie, insideHorizontal: linie, insideVertical: linie }, rows: zeilen });
  const inhalt = []; let umbruch = false;
  for (const b of bl) {
    const pb = umbruch && b.typ !== "umbruch"; if (pb) umbruch = false;
    ({
      titel: () => b.zeilen.forEach((t, i) => inhalt.push(abs([new D.TextRun({ text: t, bold: true, size: i ? 26 : 34 })], { alignment: D.AlignmentType.CENTER, spacing: { before: i ? 0 : 500, after: i === b.zeilen.length - 1 ? 600 : 160 } }))),
      h: () => inhalt.push(new D.Paragraph({ heading: [0, D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3][b.ebene], pageBreakBefore: pb, keepNext: true, spacing: { before: [0, 300, 220, 160][b.ebene], after: 100 }, children: [new D.TextRun({ text: b.text })] })),
      p: () => inhalt.push(abs(R(b.runs))), liste: () => b.punkte.forEach(t => inhalt.push(new D.Paragraph({ children: R(typeof t === "string" ? [r(t)] : t), bullet: { level: 0 }, spacing: { after: 40 } }))), abstand: () => inhalt.push(abs([])), umbruch: () => { umbruch = true; },
      kasten: () => inhalt.push(new D.Paragraph({ children: [new D.TextRun(b.text)], spacing: { before: 400, after: 200 }, border: { top: linie, bottom: linie, left: linie, right: linie } })),
      tab: () => { const br = b.breiten.map(x => Math.round(x * W / 100)), size = b.klein ? 16 : 19;
        const zeile = (z, kopf) => new D.TableRow({ tableHeader: kopf, cantSplit: true, children: z.map((c, i) => { const f = Array.isArray(c) ? {} : zr(c)[0]; return new D.TableCell({ width: { size: br[i], type: D.WidthType.DXA }, margins: { top: 40, bottom: 40, left: 80, right: 80 }, shading: kopf ? { type: D.ShadingType.CLEAR, fill: "E8EAED", color: "auto" } : undefined, children: [new D.Paragraph({ alignment: f.rechts ? D.AlignmentType.RIGHT : f.mitte ? D.AlignmentType.CENTER : D.AlignmentType.LEFT, children: R(zr(c), { b: kopf, size }) })] }); }) });
        inhalt.push(tabelle(br, [...(b.kopf ? [zeile(b.kopf, true)] : []), ...b.zeilen.map(z => zeile(z))]), abs([], { spacing: { after: 60 } })); },
      bild: () => { const w = Math.min(640, 440 * b.w / b.h); inhalt.push(abs([new D.ImageRun({ type: "png", data: new Uint8Array(b.png), transformation: { width: Math.round(w), height: Math.round(w * b.h / b.w) } })])); },
      unterschrift: () => inhalt.push(abs([]), tabelle([W / 2, W / 2], [new D.TableRow({ cantSplit: true, children: [b.links, b.rechts].map(s => new D.TableCell({ width: { size: W / 2, type: D.WidthType.DXA }, borders: { top: ohne, bottom: ohne, left: ohne, right: ohne }, children: [abs(R([s[0]])), abs([]), abs([]), abs([new D.TextRun("______________________________")], { spacing: { after: 0 } }), ...s.slice(1).map(x => abs(R([x]), { spacing: { after: 0 } }))] })) })], { borders: ohneAlle }))
    })[b.typ]();
  }
  const bild = k && new D.ImageRun({ type: k.typ, data: new Uint8Array(k.buf), transformation: { width: px(km.w), height: px(km.h) }, floating: { horizontalPosition: { relative: D.HorizontalPositionRelativeFrom.PAGE, offset: breit ? 0 : Math.round((210 - 20 - km.w) * 36000) }, verticalPosition: { relative: D.VerticalPositionRelativeFrom.PAGE, offset: breit ? 0 : 5 * 36000 }, behindDocument: true } });
  const fuss = [new D.Paragraph({ border: { top: linie }, children: [] })];
  if (fs.length) { const w = Math.floor(W / fs.length); fuss.push(tabelle(fs.map(() => w), [new D.TableRow({ children: fs.map(t => new D.TableCell({ width: { size: w, type: D.WidthType.DXA }, borders: { top: ohne, bottom: ohne, left: ohne, right: ohne }, children: t.split("\n").map(z => new D.Paragraph({ children: [new D.TextRun({ text: z, size: 13 })] })) })) })], { borders: ohneAlle })); }
  fuss.push(new D.Paragraph({ alignment: D.AlignmentType.RIGHT, children: [new D.TextRun({ size: 14, children: ["Seite ", D.PageNumber.CURRENT, " von ", D.PageNumber.TOTAL_PAGES] })] }));
  const hs = size => ({ run: { font: "Arial", size, bold: true, color: "191919" } });
  const doc = new D.Document({ title: titel, creator: pr?.gbName || "Gefahrgut-Jahresbericht", styles: { default: { document: { run: { font: "Arial", size: 20, language: { value: "de-DE" } } }, heading1: hs(26), heading2: hs(23), heading3: hs(21) } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { left: 1134, right: 1134, top: Math.max(1134, tw(km.h + (breit ? 8 : 12))), bottom: fs.length ? 1700 : 1134, header: 300, footer: 300 } } }, headers: { default: new D.Header({ children: [new D.Paragraph({ children: bild ? [bild] : [] })] }) }, footers: { default: new D.Footer({ children: fuss }) }, children: inhalt }] });
  return D.Packer.toBlob(doc);
}
/** z. B. „Klasse 3, VG II – ADR 2025, Tabelle A (Fundstelle)“ */
export const ergaenztText = e => { const q = new Map(); for (const [f, x] of Object.entries(e.ergaenzt)) { const k = x.quelle + (x.fundstelle ? ` (${x.fundstelle})` : ""); q.set(k, [...(q.get(k) || []), f === "klasse" ? "Klasse " + x.wert : f === "vg" ? "VG " + x.wert : "Benennung"]); } return [...q].map(([k, w]) => `${w.join(", ")} – ${k}`).join("; "); };
/** Rohdaten als Excel */
export async function alsExcel(a, belege) {
  const E = await excelJS(), wb = new E.Workbook(); wb.creator = "Gefahrgut-Jahresbericht";
  const T = t => t ? t.zahl() : null, D = i => i ? new Date(i + "T00:00:00Z") : null;
  const blatt = (name, spalten, zeilen) => { const w = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] }); w.columns = spalten.map(([header, width, numFmt]) => ({ header, width, style: numFmt ? { numFmt } : {} })); w.addRows(zeilen); w.getRow(1).font = { bold: true }; w.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: spalten.length } }; return w; };
  const w = blatt("Positionen", [["Nr.", 6], ["Kunde", 24], ["Geschäftsjahr", 13], ["Datum", 12, "dd.mm.yyyy"], ["Belegnummer", 18], ["Quelle", 40], ["Richtung", 28], ["Verkehrsträger", 16], ["UN-Nummer", 11], ["Benennung", 36], ["Klasse", 8], ["Verpackungsgruppe", 10], ["Ergänzt aus Stoffliste", 46], ["Hinweise", 46], ["Menge", 12, "#,##0.######"], ["Einheit", 8], ["Mengenart", 14], ["Dichte (kg/l)", 11, "0.######"], ["Menge (t)", 13, "#,##0.000"], ["Beförderungsart", 22], ["Beförderungseinheit", 18], ["Status", 10], ["Offene Gründe / bestätigte Hinweise", 60], ["Bestätigt am", 18], ["Nachweis/Notiz", 30], ["Regelwerksausgabe und Fundstelle", 60]],
    a.alle.map(({ p, e }) => [p.lfd, a.kunde.name, a.gj.name, D(p.datum), p.belegnr, quelleText(p, belege), RICHTUNGEN[p.richtung] || "", p.verkehr.map(m => VERKEHR[m].kurz).join(", "), p.un, e.benennung, p.klasse || e.klasse, e.vg, ergaenztText(e), e.info.join("; "), p.menge ? Number(p.menge) : null, p.einheit || p.einheitRoh, MENGENARTEN[p.mengenart] || "", p.dichte ? Number(p.dichte) : null, T(e.t), ARTEN[p.art], p.befoerderungseinheit, e.status === "geprueft" ? "geprüft" : "offen", e.gruende.map(x => x.text).join("; "), e.bestaetigt ? new Date(p.bestaetigung.zeit).toLocaleString("de-DE") : "", p.bestaetigung?.notiz || "", p.verkehr.map(m => { const s = e.stoffe[m]; return s?.liste ? `${VERKEHR[m].kurz} ${s.liste.ausgabe}${s.eintrag ? ": " + s.eintrag.fundstelle : ""}` : `${VERKEHR[m].kurz}: keine Liste`; }).join("; ")]));
  a.alle.forEach(({ e }, i) => { if (e.status === "offen") w.getRow(i + 2).eachCell({ includeEmpty: true }, c => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF59D" } }; }); });
  const z = []; const add = (ab, vt, m) => { for (const x of m.klassen) z.push([ab, vt, x.klasse, T(x.versendet), T(x.empfangen), T(x.summe)]); z.push([ab, vt, "Gesamt", T(m.gesamt.versendet), T(m.gesamt.empfangen), T(m.gesamt.summe)]); };
  const bl = (n, b) => { add(n, "alle (einfach gezählt)", b.a); for (const m of MODI) if (b.b[m].anzahl) add(n, VERKEHR[m].kurz, b.b[m]); };
  bl("Regulär (A/B)", a.regulaer); for (const x of ["LQ", "EQ", "1136"]) bl("C – " + ARTEN[x], a.sonder[x]);
  blatt("Auswertung", [["Abschnitt", 30], ["Verkehrsträger", 24], ["Klasse", 10], ["versendet (t)", 15, "#,##0.000"], ["empfangen (t)", 15, "#,##0.000"], ["Summe (t)", 15, "#,##0.000"]], z);
  blatt("Mengenstufe", [["Angabe", 60], ["Tonnen", 16, "#,##0.000"], ["Stufe", 28]], [["Gesamtmenge nach § 8 Abs. 5 GbV (ohne reinen Luftverkehr, ohne Abschnitt C)", T(a.stufe.t), a.stufe.text], ["mit Mengen aus Abschnitt C", T(a.stufe.tMitC), a.stufe.textMitC], ["Luftverkehr regulär (nicht eingerechnet)", T(a.stufe.luft), ""], ["Luftverkehr Abschnitt C (nicht eingerechnet)", T(a.stufe.luftC), ""], ["Offene Positionen (nicht enthalten), Anzahl: " + a.offen.length, null, ""]]);
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
