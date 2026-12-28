// Excel und CSV direkt im Gerät lesen und Spalten zuordnen (ohne KI).
import { excelJS } from "./laden.js";
import { parseZahl, parseDatum } from "./dezimal.js";
import { normUN, normVG } from "./pruefung.js";
import { hauptklasse } from "./regeln.js";

export function leseCSV(buf) {
  let t; try { t = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { t = new TextDecoder("windows-1252").decode(buf); }
  t = t.replace(/^\ufeff/, "");
  const kopf = t.slice(0, 5000).split(/\r?\n/).slice(0, 5).join("\n").replace(/"[^"]*"/g, "");
  const tr = [";", "\t", ",", "|"].map(c => [c, kopf.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const zeilen = []; let z = [], f = "", q = false, nr = 1, start = 1;
  const ende = () => { z.push(f); f = ""; if (z.some(x => x.trim())) zeilen.push({ nr: start, werte: z }); z = []; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else { if (c === "\n") nr++; f += c; } }
    else if (c === '"' && f === "") q = true;
    else if (c === tr) { z.push(f); f = ""; }
    else if (c === "\n") { ende(); nr++; start = nr; }
    else if (c !== "\r") f += c;
  }
  if (f || z.length) ende();
  return [{ name: "CSV", zeilen }];
}
function zelle(v) {
  if (v === null || v === undefined) return "";
  if (typeof v !== "object" || v instanceof Date) return typeof v === "boolean" ? String(v) : v;
  if (v.richText) return v.richText.map(r => r.text).join("");
  if ("result" in v || "formula" in v || "sharedFormula" in v) return v.error || v.result?.error ? "" : zelle(v.result);
  if (v.error) return "";
  return v.text !== undefined ? zelle(v.text) : String(v);
}
export async function leseExcel(buf) {
  const E = await excelJS(), wb = new E.Workbook();
  try { await wb.xlsx.load(buf); } catch { throw new Error("Datei ist nicht als Excel (.xlsx) lesbar. Alte .xls-Dateien bitte in Excel oder Numbers als .xlsx oder CSV sichern."); }
  return wb.worksheets.map(ws => {
    const zeilen = [];
    ws.eachRow((r, nr) => { const w = []; for (let c = 1; c <= Math.min(ws.columnCount, 200); c++) w.push(zelle(r.getCell(c).value)); if (w.some(x => String(x).trim())) zeilen.push({ nr, werte: w }); });
    return { name: ws.name, zeilen };
  }).filter(b => b.zeilen.length);
}
export const leseTabelle = (buf, name) => /\.xls[xm]$/i.test(name) ? leseExcel(buf) : /\.xls$/i.test(name) ? Promise.reject(new Error("Alte .xls-Dateien bitte als .xlsx oder CSV sichern.")) : Promise.resolve(leseCSV(buf));
export const anzeige = v => v instanceof Date ? (parseDatum(v) || "").split("-").reverse().join(".") : typeof v === "number" ? (parseZahl(v).wert ?? "").replace(".", ",") : String(v ?? "");

export const FELDER = {
  datum: ["Beförderungsdatum", /^(beförderungs|versand|liefer|transport|lade|abhol)?datum$|^tag$|^date$/i],
  belegnr: ["Belegnummer", /beleg|lieferschein|frachtbrief|sendungs?-?(nr|nummer)|auftrags?-?(nr|nummer)|document/i],
  richtung: ["versendet/empfangen", /richtung|versendet|ein-?\/?aus|bewegung/i],
  verkehr: ["Verkehrsträger", /verkehrsträger|vorschrift|transportart|mode/i],
  un: ["UN-Nummer", /^un\b|un-?\s?(nr|nummer|no)|stoffnummer/i],
  benennung: ["Benennung", /benennung|bezeichnung|stoffname|proper shipping|produkt|artikel(?!-?\s?(nr|nummer|no\b))/i],
  klasse: ["Klasse", /^(gefahr(gut|en)?-?)?klasse|^class/i],
  vg: ["Verpackungsgruppe", /verpackungsgruppe|^vg$|^pg$|packing group/i],
  menge: ["Menge", /^menge|^masse|gewicht|quantity|^netto|^brutto|nettomasse|bruttomasse/i],
  einheit: ["Einheit", /einheit|^me$|^unit/i],
  mengenart: ["Mengenart (netto/brutto/NEM)", /mengenart|netto\/brutto/i],
  dichte: ["Dichte (kg/l)", /dichte|density/i],
  art: ["Beförderungsart (LQ/EQ/1.1.3.6)", /beförderungsart|freistellung|^lq|begrenzte/i],
  befoerderungseinheit: ["Beförderungseinheit (Kennzeichen/Tour)", /beförderungseinheit|kennzeichen|^tour|fahrzeug/i]
};
export const LISTENFELDER = {
  un: ["UN-Nummer", /^un\b|un-?\s?(nr|nummer|no)/i], name: ["Benennung", /benennung|bezeichnung|proper shipping|^name/i],
  klasse: ["Klasse", /^klasse|^class|gefahrklasse/i], code: ["Klassifizierungscode", /klassifizierungscode|^code/i],
  vg: ["Verpackungsgruppe", /verpackungsgruppe|^vg$|^pg$|packing/i], bk: ["Beförderungskategorie", /beförderungskategorie|^bk$/i],
  hinweis: ["Hinweis", /hinweis|bemerkung/i], fundstelle: ["Fundstelle", /fundstelle|quelle|seite/i]
};
/** Bei der Menge geht „Nettogewicht (kg)“ vor „Menge“, das oft eine Stückzahl ist */
export function rateZuordnung(kopf, felder) {
  const z = {}, frei = new Set(kopf.keys());
  for (const [f, [, re]] of Object.entries(felder)) { const t = [...frei].filter(i => re.test(String(kopf[i]).trim())), wert = i => (mengenartAusKopf(kopf[i]) === "netto" ? 2 : 0) + (einheitAusKopf(kopf[i]) ? 1 : 0);
    const i = f === "menge" ? t.sort((a, b) => wert(b) - wert(a) || a - b)[0] : t[0]; if (i !== undefined) { z[f] = i; frei.delete(i); } }
  return z;
}
export function rateKopfzeile(zeilen, felder) {
  let best = 0, n = 0;
  zeilen.slice(0, 15).forEach((z, i) => { const k = Object.keys(rateZuordnung(z.werte, felder)).length; if (k > n) { n = k; best = i; } });
  return best;
}
const einheiten = { kg: "kg", kilogramm: "kg", kgs: "kg", t: "t", to: "t", tonne: "t", tonnen: "t", g: "g", gramm: "g", l: "l", ltr: "l", liter: "l", lt: "l", ml: "ml", milliliter: "ml", "m³": "m³", m3: "m³", cbm: "m³" };
export const normEinheit = x => einheiten[String(x ?? "").trim().toLowerCase().replace(/\.$/, "")] || "";
/** Einheit aus der Überschrift der Mengenspalte, z. B. „Menge (kg)“, „Nettogewicht in t“ */
export const einheitAusKopf = k => { const m = /(?:^|[\s([\/_-])(kg|kilogramm|to|t|tonnen|g|gramm|l|ltr|liter|ml|m³|m3|cbm)\.?\s*[)\]]?\s*$/i.exec(anzeige(k).trim()); return m ? normEinheit(m[1]) : ""; };
export const mengenartAusKopf = k => { const t = anzeige(k).toLowerCase(), n = /netto/.test(t), b = /brutto/.test(t); return n && !b ? "netto" : b && !n ? "brutto" : ""; };
export const normRichtung = x => { const t = String(x ?? "").trim().toLowerCase(); return /^(versendet|versand|ausgang|warenausgang|wa|out(bound)?|versenden)$/.test(t) ? "versendet" : /^(empfangen|empfang|eingang|wareneingang|we|in(bound)?)$/.test(t) ? "empfangen" : ""; };
export const normVerkehr = x => { const t = String(x ?? ""), r = []; if (/\bADR\b|stra(ß|ss)e|\broad\b|\blkw\b/i.test(t)) r.push("ADR"); if (/\bRID\b|schiene|eisenbahn|\bbahn\b|\brail\b/i.test(t)) r.push("RID"); if (/\bADN\b|binnenschiff/i.test(t)) r.push("ADN"); if (/\bIMDG\b|\bsee(verkehr|fracht|schiff)?\b|\bsea\b/i.test(t)) r.push("IMDG"); if (/\bIATA\b|\bluft(verkehr|fracht)?\b|\bair\b/i.test(t)) r.push("IATA"); return r; };
export const normMengenart = x => { const t = String(x ?? "").trim().toLowerCase(); return /^(nem|nettoexplosiv)/.test(t) ? "nem" : /^(netto|net|n)\b/.test(t) ? "netto" : /^(brutto|gross|b)\b/.test(t) ? "brutto" : ""; };
/** "" = nichts angegeben → regulär; null = Angabe nicht verständlich */
export const normArt = x => { const t = String(x ?? "").trim(); if (!t || /^(regulär|normal|nein|-|0|voll)$/i.test(t)) return "regulaer"; if (/1\.1\.3\.6/.test(t)) return "1136"; if (/\bLQ\b|begrenzte|3\.4\b|limited/i.test(t)) return "LQ"; if (/\bEQ\b|freigestellte menge|3\.5\b|excepted/i.test(t)) return "EQ"; return null; };

export const leerePosition = () => ({ datum: "", belegnr: "", richtung: "", verkehr: [], un: "", benennung: "", klasse: "", vg: "", menge: "", einheit: "", einheitRoh: "", mengenart: "", dichte: "", art: "regulaer", befoerderungseinheit: "", stoff: {}, herkunft: {}, hinweise: [], bestaetigung: null });

/** Rohwerte (Text wie im Beleg) → Position. vorgabe = Angaben des Nutzers für fehlende Werte. */
export function ausRohwerten(r, vorgabe = {}, format = "de") {
  const p = leerePosition(), H = p.hinweise, da = f => r[f] !== undefined && r[f] !== null && String(r[f]).trim() !== "";
  const nimm = (f, wert, text) => { if (da(f)) { if (wert) { p[f] = wert; p.herkunft[f] = "Beleg"; } else H.push({ code: "unlesbar:" + f, text: text || `${FELDER[f][0]} „${anzeige(r[f])}“ nicht eindeutig lesbar` }); } else if (vorgabe[f] && vorgabe[f].length) { p[f] = vorgabe[f]; p.herkunft[f] = "Vorgabe beim Import"; } };
  nimm("datum", da("datum") && parseDatum(r.datum)); nimm("belegnr", anzeige(r.belegnr).trim()); nimm("benennung", anzeige(r.benennung).trim());
  nimm("befoerderungseinheit", anzeige(r.befoerderungseinheit).trim());
  nimm("un", normUN(anzeige(r.un))); nimm("richtung", normRichtung(r.richtung)); nimm("mengenart", normMengenart(r.mengenart));
  const v = normVerkehr(r.verkehr); nimm("verkehr", v.length ? v : null);
  if (da("klasse")) { p.klasse = anzeige(r.klasse).trim().replace(/^(kl\.?|klasse)\s*/i, "").replace(/^(\d),(\d)/, "$1.$2"); p.herkunft.klasse = "Beleg"; }
  if (da("vg") && !/^(-|–|keine|n\/?a)$/i.test(String(r.vg).trim())) nimm("vg", normVG(r.vg));
  let menge = r.menge;
  if (typeof menge === "string") { const m = /^(.*\d)\s*([a-zA-Z³][\wäöü³./]*)$/.exec(menge.trim()); if (m) { menge = m[1]; if (!da("einheit")) r = { ...r, einheit: m[2] }; } }
  for (const [f, w] of [["menge", menge], ["dichte", r.dichte]]) {
    if (!da(f)) { if (vorgabe[f]) { p[f] = vorgabe[f]; p.herkunft[f] = "Vorgabe beim Import"; } continue; }
    const z = parseZahl(w, format);
    if (z.wert === null) H.push({ code: "unlesbar:" + f, text: `${FELDER[f][0]} „${anzeige(w)}“ nicht eindeutig lesbar` });
    else { p[f] = z.wert; p.herkunft[f] = "Beleg"; if (z.mehrdeutig) H.push({ code: "mehrdeutig:" + f, text: `Zahl „${anzeige(w)}“ ist mehrdeutig (Tausenderpunkt oder Dezimalpunkt?)` }); }
  }
  const eh = r.einheit;
  if (eh !== undefined && String(eh).trim()) { p.einheit = normEinheit(eh); p.einheitRoh = p.einheit ? "" : String(eh).trim(); p.herkunft.einheit = "Beleg"; }
  else if (vorgabe.einheit) { p.einheit = vorgabe.einheit; p.herkunft.einheit = "Vorgabe beim Import"; }
  if (da("art")) { const a = normArt(r.art); if (a) p.art = a; else H.push({ code: "unlesbar:art", text: `Beförderungsart „${anzeige(r.art)}“ nicht eindeutig lesbar` }); p.herkunft.art = "Beleg"; }
  return p;
}
export function stofflisteAus(zeilen, zuordnung) {
  const eintraege = [], verworfen = []; const w = (z, f) => zuordnung[f] === undefined ? "" : anzeige(z.werte[zuordnung[f]]).replace(/\s+/g, " ").trim();
  for (const z of zeilen) {
    const un = normUN(w(z, "un")); if (!un) { verworfen.push({ zeile: z.nr, grund: "keine UN-Nummer: " + w(z, "un").slice(0, 40) }); continue; }
    const klasse = w(z, "klasse").replace(/^(\d),(\d)/, "$1.$2"), vgRoh = w(z, "vg"), vg = normVG(vgRoh), bk = w(z, "bk").replace(/\s*\(.*$/, "");
    let hinweis = w(z, "hinweis"); if (vgRoh && !vg && !/^[-–]$/.test(vgRoh)) hinweis = (vgRoh + " " + hinweis).trim();
    if (!hauptklasse(klasse)) hinweis = (hinweis + ` Klasse „${klasse}“ nicht lesbar`).trim();
    eintraege.push({ un, name: w(z, "name"), klasse, code: w(z, "code"), vg, bk: /^[0-4]$/.test(bk) ? bk : "", hinweis, fundstelle: w(z, "fundstelle") || `Zeile ${z.nr}` });
  }
  return { eintraege, verworfen };
}
