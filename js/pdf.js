// PDF mit Textebene direkt im Gerät lesen (ohne KI): Tabellen über die Lage der Spalten, sonst Angaben „UN …, Klasse, VG“ im Fließtext.
// Grundsatz: Was sich nicht eindeutig zuordnen lässt, bekommt einen Hinweis und bleibt offen.
import { pdfJS, pdfOeffnen } from "./laden.js";
import { FELDER, rateZuordnung } from "./tabelle.js";
import { parseDatum } from "./dezimal.js";
import { normUN } from "./pruefung.js";

const ueberlappt = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
/** Textstücke [{t,x,y,w,h}] → Zeilen mit Abschnitten; ein Abstand größer als ein Wortabstand trennt Abschnitte */
export function zeilenAus(stuecke) {
  const z = [];
  for (const s of stuecke.filter(s => s.t.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const l = z.findLast(l => Math.abs(l.y - s.y) <= .4 * Math.min(l.h, s.h)); if (l) l.s.push(s); else z.push({ y: s.y, h: s.h, s: [s] });
  }
  return z.sort((a, b) => a.y - b.y).map((l, i) => {
    const seg = [];
    for (const s of l.s.sort((a, b) => a.x - b.x)) {
      const v = seg.at(-1), ab = v ? s.x - v.x1 : 0;
      if (v && ab < .55 * s.h) { v.t += (ab > .12 * s.h && !/\s$/.test(v.t) ? " " : "") + s.t; v.x1 = Math.max(v.x1, s.x + s.w); } else seg.push({ t: s.t, x0: s.x, x1: s.x + s.w });
    }
    for (const s of seg) s.t = s.t.replace(/\s+/g, " ").trim();
    return { nr: i + 1, y: l.y, h: l.h, seg, text: seg.map(s => s.t).join("  ") };
  });
}
const guete = k => { const z = rateZuordnung(k.map(s => s.t), FELDER), n = Object.keys(z).length; return z.menge !== undefined && (z.un !== undefined || z.benennung !== undefined) || (n >= 3 && z.un !== undefined) ? n : 0; };
/** Verschmolzene Überschriften wie „Klasse VG“ trennen, wenn jedes Wort für sich eine andere Spalte bezeichnet */
function trenneKopf(s) {
  const w = s.t.split(" "), f = w.map(x => Object.keys(rateZuordnung([x], FELDER))[0]); if (w.length < 2 || f.some(x => !x) || new Set(f).size < w.length) return [s];
  const b = (s.x1 - s.x0) / s.t.length; let i = 0; return w.map(t => { const r = { t, x0: s.x0 + i * b, x1: s.x0 + (i + t.length) * b }; i += t.length + 1; return r; });
}
const VORN = { un: /^(?:UN\s*)?\d{4}(?=\s)/i, datum: /^\d{1,2}\.\d{1,2}\.\d{2,4}(?=\s)/ };
const HINTEN = { vg: /(?<=\s)I{1,3}$/, klasse: /(?<=\s)[1-9](?:\.\d)?[A-S]?$/, menge: /(?<=\s)\d[\d.,]*$/, einheit: /(?<=\s)(?:kg|t|l|g|ml)$/i };
/** Zusammenhängender Text über mehreren Spalten: nur trennen, wenn höchstens eine Spalte kein festes Muster hat. felder: Feldname je Spalte */
export function trenneZelle(text, felder) {
  const r = felder.map(() => null); let t = text.trim(), a = 0, e = felder.length - 1;
  while (a < e && VORN[felder[a]]?.test(t)) { r[a] = VORN[felder[a]].exec(t)[0]; t = t.slice(r[a].length).trim(); a++; }
  while (e > a && HINTEN[felder[e]]?.test(t)) { r[e] = HINTEN[felder[e]].exec(t)[0]; t = t.slice(0, -r[e].length).trim(); e--; }
  if (a !== e || !t) return null; r[a] = t; return r;
}
/** Überschriftenzeile suchen, auch über bis zu drei Druckzeilen */
function kopfSuchen(zeilen) {
  let best = null;
  zeilen.forEach((l, i) => {
    let k = l.seg.flatMap(trenneKopf).map(s => ({ ...s }));
    for (let n = 0; n < 3; n++) {
      if (n) {
        const f = zeilen[i + n], v = zeilen[i + n - 1]; if (!f || f.y - v.y > 1.8 * l.h || f.seg.some(s => /\d/.test(s.t))) break;
        k = k.map(s => ({ ...s })); for (const s of f.seg) { const a = k.filter(c => ueberlappt(c, s) > 0); if (a.length === 1) { const c = a[0]; c.t = /-$/.test(c.t) && /^[a-zäöü]/.test(s.t) ? c.t.slice(0, -1) + s.t : c.t + " " + s.t; c.x0 = Math.min(c.x0, s.x0); c.x1 = Math.max(c.x1, s.x1); } else if (!a.length) k.push({ ...s }); }
        k.sort((a, b) => a.x0 - b.x0);
      }
      const g = guete(k); if (g > (best?.g || 0) || (n && g && best?.i === i && g === best.g)) best = { g, i, bis: i + n, sp: k };
    }
  });
  return best;
}
const UN = /\bUN[\s-]*(?:Nr\.?|Nummer)?[\s:-]*(\d{4})(?!\d)/gi;
const EINHEIT = "kg|kilogramm|to|tonnen?|t|gramm|g|liter|ltr\\.?|l|ml|m³|m3|cbm";
/** Angaben in der Reihenfolge nach 5.4.1.1.1 ADR: UN-Nummer, Benennung, Klasse (Zettel), Verpackungsgruppe */
export function unAngaben(text) {
  const m = [...text.matchAll(UN)];
  return m.map((x, i) => {
    const r = text.slice(x.index + x[0].length, m[i + 1]?.index ?? text.length).replace(/^[\s,;:]+/, "");
    const k = /^(.*?),\s*(?:(?:Klasse|Kl\.|class)\s*)?([1-9](?:\.\d)?[A-S]?(?:\s*\([\d.,+\s]+\))?)(?=\s*(?:,|\(|$)|\s+[^\d%\s])(?:\s*,\s*(?:(?:VG|PG|Verpackungsgruppe)\s*)?(I{1,3})\b)?/.exec(r);
    return { un: x[1], benennung: k ? k[1].trim() : "", klasse: k ? k[2].replace(/\s+/g, " ").trim() : "", vg: k?.[3] || "", rest: k ? r.slice(k[0].length) : r };
  });
}
/** Genau eine Mengenangabe mit Einheit im Text, sonst Hinweis */
export function mengeAus(text) {
  const t = text.replace(UN, " "), m = [...t.matchAll(new RegExp(`(?<![\\d.,/])(\\d[\\d.]*(?:,\\d+)?|\\d+(?:[.,]\\d+)?)\\s*(${EINHEIT})(?![\\wäöüß³/])`, "gi"))];
  // Bezeichnung steht entweder vor allen Zahlen („netto 200 kg“) oder dahinter („200 kg netto“)
  const vorn = m.length && /(netto|brutto)\s*:?\s*$/i.test(t.slice(0, m[0].index));
  const art = x => (vorn ? /(netto|brutto)\s*:?\s*$/i.exec(t.slice(0, x.index)) : /^\s*\(?(netto|brutto)/i.exec(t.slice(x.index + x[0].length)))?.[1].toLowerCase() || "";
  if (!m.length) return null;
  const netto = m.filter(x => art(x) === "netto"), x = m.length === 1 ? m[0] : netto.length === 1 ? netto[0] : null;
  if (!x) return { mehrere: true };
  const davor = t.slice(0, x.index), ohne = (davor + " " + t.slice(x.index + x[0].length)).replace(/\([^)]*\)/g, " ");
  const andere = /(^|[\s\d])(x|×|à|je|a)\s*$/i.test(davor) || (!art(x) && /(?<![\w.,/(])\d+(?![\w.,/)])/.test(ohne));
  return { menge: `${x[1]} ${x[2]}`, mengenart: art(x), unsicher: andere };
}
const artAus = t => /\bLQ\b|begrenzten? Mengen?|limited quantit/i.test(t) ? "LQ" : /\bEQ\b|freigestellten? Mengen?|excepted quantit/i.test(t) ? "EQ" : /1\.1\.3\.6/.test(t) ? "1.1.3.6" : "";
/** Kopfangaben einer Seite: nur mit gedruckter Bezeichnung und nur, wenn eindeutig */
export function kopfAngaben(zeilen) {
  const such = (bez, wert) => { const w = new Set(); zeilen.forEach((l, i) => l.seg.forEach((s, j) => {
    const m = bez.exec(s.t); if (!m) return; const n = s.t.slice(m.index + m[0].length).replace(/^[\s:.]+/, ""), unten = (zeilen.slice(i + 1, i + 3).filter(z => z.y - l.y < 2.6 * l.h).flatMap(z => z.seg).find(x => ueberlappt(x, s) > 0) || {}).t;
    for (const k of [n, l.seg[j + 1]?.t, unten]) { const v = k && wert(k); if (v) { w.add(v); break; } } })); return [...w]; };
  const dat = t => { const m = /^\D{0,3}(\d{1,2}\.\s?\d{1,2}\.\s?\d{2,4}|\d{4}-\d{2}-\d{2})(?!\d)/.exec(t); return m ? parseDatum(m[1].replace(/\s/g, "")) : ""; };
  const nr = t => { const m = /^((?=[\w\/.-]*\d)[A-Z0-9][\w\/.-]{2,})/i.exec(t); return m && !parseDatum(m[1]) ? m[1].replace(/[.-]+$/, "") : ""; };
  const name = t => /[a-zäöü]{3}/i.test(t) ? t.slice(0, 120) : "";
  let datum = such(/\b(beförderungs|versand|liefer|lade|verlade|abhol|transport|übergabe)datum\b/i, dat), datumsart = "";
  if (!datum.length) { datum = such(/\b(lieferschein|beleg|auftrags)?datum\b|\bdate\b/i, dat); datumsart = datum.length ? "Belegdatum" : ""; }
  let beleg = []; for (const re of [/\bLieferschein(?:[\s-]*(?:Nr\.?|Nummer|No\.?))?(?![a-zäöü])/i, /\b(?:CMR-)?Frachtbrief(?:[\s-]*(?:Nr\.?|Nummer))?(?![a-zäöü])/i, /\b(?:Beleg|Sendungs|Auftrags|Dokument)-?\s?(?:Nr\.?|Nummer)/i]) if ((beleg = such(re, nr)).length) break;
  const eins = a => a.length === 1 ? a[0] : "";
  return { datum: eins(datum), datumsart, datumMehrfach: datum.length > 1, belegnr: eins(beleg), belegMehrfach: beleg.length > 1, absender: eins(such(/^(absender|versender|consignor)\b/i, name)), empfaenger: eins(such(/^((waren)?empfänger|consignee)\b/i, name)), art: artAus(zeilen.map(z => z.text).join(" ")) };
}
/** seiten: [{seite, zeilen, scan}] → Tabelle im gleichen Format wie Excel/CSV */
export function tabelleAus(seiten) {
  const titel = [], raus = [], warnungen = []; let sp = null, kopfVor = null, einzelbeleg = false;
  const ix = t => { const i = titel.indexOf(t); return i < 0 ? titel.push(t) - 1 : i; };
  for (const { seite, zeilen, scan } of seiten) {
    if (!zeilen.length) continue;
    let kopf = kopfAngaben(zeilen.filter(z => z.seg.length < 9)); const k = kopfSuchen(zeilen);
    if (!kopf.datum && !kopf.datumMehrfach && !kopf.belegnr && !kopf.belegMehrfach && kopfVor) kopf = { ...kopfVor, art: kopf.art }; // Folgeseite desselben Belegs
    kopfVor = kopf; if (kopf.belegnr) einzelbeleg = true;
    const neu = [], add = (z, werte, text, hinweise) => { const r = { nr: z.nr, seite, werte, text, hinweise, kopf, scan }; neu.push(r); return r; };
    if (k) sp = k.sp;
    if (sp) {
      const z = rateZuordnung(sp.map(s => s.t), FELDER), feld = sp.map((_, i) => Object.keys(z).find(f => z[f] === i)), cols = sp.map(s => ({ ...s })), daten = zeilen.slice(k ? k.bis + 1 : 0);
      const treffer = s => sp.map((c, i) => [i, ueberlappt(c, s)]).filter(x => x[1] > 0);
      for (const l of daten) { const t = l.seg.map(treffer); if (t.filter(x => x.length === 1).length >= Math.min(3, sp.length)) l.seg.forEach((s, i) => { if (t[i].length === 1) { const c = cols[t[i][0][0]]; c.x0 = Math.min(c.x0, s.x0); c.x1 = Math.max(c.x1, s.x1); } }); }
      let vor = null;
      for (const l of daten) {
        const werte = sp.map(() => ""), h = [], text = z.benennung; let unklar = false;
        for (const s of l.seg) {
          let c = treffer(s);
          if (c.length > 1) { const v = c[0][0], g = trenneZelle(s.t, feld.slice(v, v + c.length)); if (g && g.every((_, n) => !werte[v + n])) { g.forEach((w, n) => { werte[v + n] = w; }); continue; } unklar = true; }
          if (!c.length) c = cols.map((c, i) => [i, ueberlappt(c, s)]).filter(x => x[1] > 0);
          c.sort((a, b) => b[1] - a[1]); let i = c[0]?.[0];
          if (i === undefined) { const d = cols.map((c, i) => [i, Math.max(c.x0 - s.x1, s.x0 - c.x1)]).sort((a, b) => a[1] - b[1]); i = d[0][0]; if (d[1] && d[0][1] > .5 * d[1][1]) unklar = true; }
          werte[i] = werte[i] ? werte[i] + (i === text ? " " : " | ") + s.t : s.t;
        }
        if (z.un !== undefined && z.benennung === z.un + 1 && !werte[z.un] && /^\d{4}\s/.test(werte[z.benennung])) { werte[z.un] = werte[z.benennung].slice(0, 4); werte[z.benennung] = werte[z.benennung].slice(5); unklar = true; }
        const voll = werte.map((w, i) => w ? i : -1).filter(i => i >= 0);
        if (vor && text !== undefined && voll.length === 1 && voll[0] === text && l.y - vor.y < 2.2 * l.h && !/^(gesamt|summe|total|übertrag)/i.test(werte[text])) { vor.r.roh[text] += " " + werte[text]; vor.r.text += "  " + l.text; vor.y = l.y; continue; }
        if (unklar) h.push({ code: "spalte", text: "PDF: Spalten dieser Zeile nicht eindeutig getrennt – bitte mit dem Beleg vergleichen" });
        const r = add(l, null, l.text, h); r.roh = werte; vor = { y: l.y, r };
      }
      for (const r of [...neu]) {
        const setze = (werte, z2 = r) => { z2.werte = []; sp.forEach((s, i) => { if (z.un !== undefined || i !== z.benennung) z2.werte[ix(s.t)] = werte[i]; }); };
        const a = z.un === undefined ? unAngaben(r.roh.join("  ")) : [];
        if (z.un !== undefined || !a.length) { setze(r.roh); r.ohneUnSpalte = z.un === undefined; continue; }
        a.forEach((x, n) => { // UN-Angabe steht in der Bezeichnung
          const q = n ? { ...r, hinweise: [...r.hinweise] } : r; if (n) neu.splice(neu.indexOf(r) + n, 0, q);
          if (a.length > 1 && !n) r.hinweise.push({ code: "mehrere_un", text: "PDF: mehrere UN-Nummern in einer Zeile – Menge bitte zuordnen" }); setze(r.roh, q);
          for (const [t, w] of [["UN-Nummer", x.un], ["Benennung (ADR)", x.benennung], ["Klasse", x.klasse], ["Verpackungsgruppe", x.vg], ["Beförderungsart", artAus(r.text)]]) if (w) q.werte[ix(t)] = w;
        });
      }
    }
    if (!neu.some(r => r.werte.some((w, i) => w && /^UN\b|UN-?\s?(Nr|Nummer)/i.test(titel[i]) && /\d{4}/.test(w)))) { // keine Tabelle: Fließtext
      neu.length = 0; const nur = zeilen.map(l => unAngaben(l.text)); if (!k) sp = null;
      zeilen.forEach((l, i) => nur[i].forEach((x, n, alle) => {
        const h = [], r = add(l, [], l.text, h); let m = alle.length === 1 ? mengeAus(x.rest) || mengeAus(l.text.slice(0, l.text.search(UN))) : null;
        // zweite Druckzeile der Angabe: Klasse steht erst dort
        if (!x.klasse && zeilen[i + 1] && !nur[i + 1].length) { const y = unAngaben(l.text + " " + zeilen[i + 1].text)[n]; if (y?.klasse) { x = y; r.text += "  " + zeilen[i + 1].text; m ||= mengeAus(y.rest); } }
        if (!m && alle.length === 1) for (const ri of [-1, 1]) { const c = []; for (let j = i + ri; Math.abs(j - i) <= 2 && zeilen[j] && !nur[j].length; j += ri) { const q = mengeAus(zeilen[j].text); if (q) c.push([q, zeilen[j]]); } if (c.length === 1 && c[0][0].menge) { m = c[0][0]; h.push({ code: "menge_zeile", text: `PDF: Menge steht in einer anderen Zeile („${c[0][1].text.slice(0, 60)}“) – bitte vergleichen` }); r.text += "  " + c[0][1].text; break; } if (c.length) break; }
        if (m?.mehrere || alle.length > 1) h.push({ code: "menge_mehrere", text: "PDF: Menge dieser Position nicht eindeutig – bitte aus dem Beleg eintragen" });
        if (m?.unsicher) h.push({ code: "menge_unsicher", text: "PDF: weitere Zahlen neben der Menge (z. B. Stückzahl) – bitte vergleichen" });
        for (const [t, w] of [["UN-Nummer", x.un], ["Benennung (ADR)", x.benennung], ["Klasse", x.klasse], ["Verpackungsgruppe", x.vg], ["Menge", m?.menge], ["Mengenart", m?.mengenart], ["Beförderungsart", artAus(r.text)]]) if (w) r.werte[ix(t)] = w;
        einzelbeleg = true;
      }));
    }
    const da = neu.flatMap(r => r.werte).join(" ");
    const fehlt = [...new Set(zeilen.flatMap(l => [...l.text.matchAll(UN)].map(m => m[1])))].filter(u => !da.includes(u));
    if (fehlt.length) warnungen.push(`Seite ${seite}: UN ${fehlt.join(", ")} steht im Text, wurde aber keiner Position zugeordnet.`);
    raus.push(...neu);
  }
  // Zeile einer Tabelle ohne UN-Nummer nur behalten, wenn sie wie eine Position aussieht
  const z = rateZuordnung(titel, FELDER), hat = (r, f) => String(r.werte[z[f]] ?? "").trim(), weg = [];
  const zeilen = raus.filter(r => { const ok = /\d/.test(hat(r, "un")) || (!r.ohneUnSpalte && /^\d/.test(hat(r, "menge")) && r.werte.filter(Boolean).length >= 3 && !r.werte.some(w => /^(gesamt|summe|zwischensumme|total|übertrag)/i.test(w || ""))); if (!ok && /\d/.test(hat(r, "menge"))) weg.push(`Seite ${r.seite}: ${r.text}`); return ok; });
  for (const r of zeilen) { r.werte = titel.map((_, i) => r.werte[i] ?? ""); delete r.roh; r.einzelbeleg = einzelbeleg; }
  const scans = seiten.filter(s => !s.zeilen.length).map(s => s.seite); if (scans.length && scans.length < seiten.length) warnungen.push(`Seite ${scans.join(", ")}: kein lesbarer Text (Scan oder Bild).`);
  // Zahlenformat nur festlegen, wenn die Mengenspalte es eindeutig zeigt; sonst "auto" (mehrdeutige Zahlen bleiben offen)
  const mg = zeilen.map(r => (/^[\d.,]+/.exec(hat(r, "menge")) || [""])[0]), de = mg.some(x => /^\d{1,3}(\.\d{3})*,\d+$/.test(x) && !/^\d{1,3},\d{3}$/.test(x) || /^\d+,\d{1,2}$/.test(x)), en = mg.some(x => /^\d{1,3}(,\d{3})+\.\d+$/.test(x) || /^\d+\.\d{1,2}$/.test(x) || /^\d{4,}\.\d+$/.test(x));
  const format = de && !en ? "de" : en && !de ? "en" : "auto";
  return { format, lesbar: z.un !== undefined && zeilen.some(r => normUN(hat(r, "un"))), nurScan: scans.length === seiten.length, warnungen, weg, blatt: { name: "PDF", zeilen: [{ nr: 0, werte: titel }, ...zeilen] } };
}
export async function lesePdf(daten, melden = () => {}) {
  const P = await pdfJS(), d = await pdfOeffnen(daten).catch(() => { throw new Error("PDF ist beschädigt oder passwortgeschützt."); }), seiten = [];
  try {
    for (let i = 1; i <= d.numPages; i++) {
      melden(`Seite ${i} von ${d.numPages}`);
      const s = await d.getPage(i), v = s.getViewport({ scale: 1 }), c = await s.getTextContent(), st = [];
      for (const x of c.items) { if (!x.str) continue; const m = P.Util.transform(v.transform, x.transform), h = Math.hypot(m[2], m[3]); if (Math.abs(m[1]) > .2 * Math.abs(m[0]) || m[0] <= 0) continue; st.push({ t: x.str, x: m[4], y: m[5], w: x.width, h: h || 8 }); }
      const zeilen = zeilenAus(st); let scan = false;
      if (zeilen.some(l => /\d{4}/.test(l.text))) { const o = await s.getOperatorList(); scan = o.fnArray.some((f, n) => f === P.OPS.setTextRenderingMode && o.argsArray[n][0] === 3); } // unsichtbarer Text = Texterkennung über einem Scan
      seiten.push({ seite: i, zeilen, scan }); s.cleanup();
    }
  } finally { await d.loadingTask.destroy(); }
  return tabelleAus(seiten);
}
