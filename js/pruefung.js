// Prüfung der Positionen: Status, Gründe, Stoffzuordnung, Tonnen. Reine Funktionen ohne Oberfläche.
import { Dez, datumDe } from "./dezimal.js";
import { EINHEITEN, MODI, VERKEHR, hauptklasse, NICHT_NACHSCHLAGBAR as NN } from "./regeln.js";

export function normUN(x) {
  const m = /^(?:UN|ID)?\s*[-.]?\s*(\d{1,4})$/i.exec(String(x ?? "").trim());
  return m ? m[1].padStart(4, "0") : "";
}
export function normVG(x) {
  const t = String(x ?? "").trim().toUpperCase().replace(/^(VG|PG|VERPACKUNGSGRUPPE)\s*/, "");
  return { I: "I", II: "II", III: "III", 1: "I", 2: "II", 3: "III" }[t] || "";
}
/** Tonnen als exakter Dezimalwert oder null */
export function tonnen(p) {
  const e = EINHEITEN[p.einheit];
  if (!e || !p.menge) return null;
  const m = Dez.von(p.menge);
  if (m.cmp(0) <= 0) return null;
  if (e.masse !== undefined) return m.durch10(e.masse);
  if (!p.dichte) return null;
  const d = Dez.von(p.dichte);
  if (d.cmp(0) <= 0) return null;
  const liter = e.volumen >= 0 ? m.durch10(e.volumen) : m.mal(new Dez(10n ** BigInt(-e.volumen)));
  return liter.mal(d).durch10(3);
}

const index = new WeakMap();
export function eintraegeZu(liste, un) {
  let ix = index.get(liste);
  if (!ix) { ix = new Map(); liste.eintraege.forEach((e, nr) => { const a = ix.get(e.un) || []; a.push({ ...e, nr }); ix.set(e.un, a); }); index.set(liste, ix); }
  return ix.get(un) || [];
}
const sig = es => es.map(e => [hauptklasse(e.klasse), e.code, e.vg, e.bk, e.hinweis].join("|")).sort().join("#");

/** Stoffzuordnung für einen Verkehrsträger */
export function stoff(p, modus, listen, gj) { // gj nur bei Jahreslisten: Zeitraum statt Einzeldatum
  const G = []; const kurz = VERKEHR[modus].kurz;
  const g = (code, text) => G.push({ code: code + ":" + modus, text });
  if ((!p.datum && !gj) || !p.un) return { gruende: G, eintraege: [] };
  const wann = p.datum ? `den ${datumDe(p.datum)}` : `das Geschäftsjahr ${gj.name}`;
  const alle = listen.filter(l => l.vorschrift === modus);
  const von = p.datum || gj.von, bis = p.datum || gj.bis;
  const guelt = alle.filter(l => l.von <= bis && von <= l.bis).sort((a, b) => b.von.localeCompare(a.von));
  const ueber = alle.filter(l => p.datum && l.bis < p.datum && l.uebergangBis && p.datum <= l.uebergangBis);
  const moeglich = [...guelt, ...ueber];
  const wahl = p.stoff?.[modus];
  let liste = wahl?.listeId && moeglich.find(l => l.id === wahl.listeId);
  if (!liste) liste = guelt[0];
  if (!liste) { g("keine_liste", `Keine Stoffliste ${kurz} für ${wann} hinterlegt – ${NN}`); return { gruende: G, eintraege: [], moeglich }; }
  if (!p.datum && (guelt.at(-1).von > von || guelt[0].bis < bis)) g("keine_liste", `Die Stofflisten ${kurz} decken das Geschäftsjahr ${gj.name} nicht vollständig ab – ${NN}`);
  const eintraege = eintraegeZu(liste, p.un);
  if (moeglich.length > 1 && !wahl?.listeId && moeglich.some(l => sig(eintraegeZu(l, p.un)) !== sig(eintraege)))
    g("uebergang", `Für ${wann} sind mehrere Ausgaben ${kurz} anwendbar und unterscheiden sich für UN ${p.un} – bitte Ausgabe wählen`);
  if (!eintraege.length) { g("un_unbekannt", `UN ${p.un} steht nicht in der Stoffliste ${kurz} ${liste.ausgabe} – ${NN}`); return { liste, eintraege, gruende: G, moeglich }; }
  const hk = hauptklasse(p.klasse), woher = /^Eingabe/.test(p.herkunft?.klasse || "") ? "(Eingabe)" : "im Beleg";
  let offeneWahl = "", eintrag = wahl && wahl.nr !== undefined && wahl.listeId === liste.id ? eintraege.find(e => e.nr === wahl.nr) : null;
  if (!eintrag) {
    if (eintraege.length === 1) eintrag = eintraege[0];
    else {
      const passt = eintraege.filter(e => (!p.vg || e.vg === p.vg) && (!hk || hauptklasse(e.klasse) === hk));
      if (p.vg && passt.length === 1) eintrag = passt[0]; // Verpackungsgruppe aus dem Beleg bestimmt den Eintrag eindeutig
      else offeneWahl = `UN ${p.un} hat ${eintraege.length} Einträge in ${kurz} ${liste.ausgabe}`;
    }
  }
  if (hk && !eintraege.some(e => hauptklasse(e.klasse) === hk) || (hk && eintrag && hauptklasse(eintrag.klasse) !== hk))
    g("klasse_abweichend", `Klasse ${p.klasse} ${woher} weicht von ${kurz} ${liste.ausgabe} ab (Klasse ${[...new Set((eintrag ? [eintrag] : eintraege).map(e => e.klasse))].join(" / ")})`);
  else if (eintrag && /^1\.\d/.test(p.klasse || "") && /^1\.\d/.test(eintrag.code || "") && p.klasse.replace(/\s/g, "").slice(0, 3) !== eintrag.code.slice(0, 3))
    g("klasse_abweichend", `Unterklasse ${p.klasse} ${woher} weicht vom Klassifizierungscode ${eintrag.code} (${kurz} ${liste.ausgabe}) ab`);
  if (p.vg && (eintrag ? eintrag.vg !== p.vg : !eintraege.some(e => e.vg === p.vg)))
    g("vg_abweichend", `Verpackungsgruppe ${p.vg} passt nicht zum Eintrag ${kurz} ${liste.ausgabe} (${(eintrag ? [eintrag] : eintraege).map(e => e.vg || "keine").join(" / ")})`);
  if (eintrag?.hinweis) g("hinweis", `Stoffliste ${kurz} ${liste.ausgabe}: „${eintrag.hinweis}“`);
  // Werte, die alle noch möglichen Einträge gemeinsam haben, stehen fest – auch wenn der Eintrag selbst noch zu wählen ist.
  const inFrage = eintrag ? [eintrag] : (e => e.length ? e : eintraege)(eintraege.filter(e => (!p.vg || e.vg === p.vg) && (!hk || hauptklasse(e.klasse) === hk)));
  const gleich = f => { const w = new Set(inFrage.map(f)); return w.size === 1 ? [...w][0] || "" : ""; };
  const widerspruch = G.some(x => /_abweichend:/.test(x.code)); // dann kann auch die UN-Nummer falsch sein: nichts ergänzen
  const fest = widerspruch ? {} : { klasse: gleich(e => hauptklasse(e.klasse)), vg: gleich(e => e.vg), benennung: gleich(e => e.name) };
  // Gleiche Klasse in allen möglichen Einträgen: Tonnen je Klasse stehen fest, die Auswahl ist nur ein Hinweis. Sonst muss gewählt werden.
  const info = [];
  if (offeneWahl) { if (fest.klasse && !inFrage.some(e => e.hinweis)) info.push(`${offeneWahl}, alle mit Klasse ${fest.klasse}; ${fest.vg || inFrage.every(e => !e.vg) ? "Eintrag" : "Verpackungsgruppe"} nicht eindeutig`); else g("mehrere", `${offeneWahl} – bitte auswählen`); }
  return { liste, eintraege, eintrag, gruende: G, info, moeglich, fest, fundstelle: [...new Set(inFrage.map(e => e.fundstelle).filter(Boolean))].join("; ") };
}
/** Bezeichnung der Quelle einer Ergänzung */
export const listenName = s => `${VERKEHR[s.liste.vorschrift].kurz} ${s.liste.ausgabe}${s.liste.vorschrift === "ADR" ? ", Tabelle A" : ", Stoffliste"}`;

/** Belege (Tabellen), die für keine Zeile ein Datum enthalten: Jahreslisten. Es gilt das beim Import gewählte Geschäftsjahr. */
export function jahreslisten(pos) {
  const m = new Map();
  for (const p of pos) if (p.quelle?.zeile) { const k = p.quelle.belegId || "", hat = p.herkunft?.datum === "Beleg" || (p.hinweise || []).some(h => h.code === "unlesbar:datum"); m.set(k, (m.get(k) ?? true) && !hat); }
  return p => !p.datum && !!p.quelle?.zeile && !p.quelle.einzelbeleg && m.get(p.quelle.belegId || "") === true;
}
/** Vollständige Prüfung. ctx: {listen, gj:{von,bis}, duplikate:Map(id→Nr.)} */
export function pruefe(p, ctx) {
  const G = []; const g = (code, text, hart = false) => G.push({ code, text, hart });
  const st = {}, info = [], zeitraum = !!ctx.gj && !!ctx.jahresliste?.(p);
  const modi = p.verkehr || [], basis = st.ADR = stoff(p, "ADR", ctx.listen, zeitraum ? ctx.gj : null), hatBasis = basis.eintraege.length > 0;
  for (const m of modi) st[m] ??= stoff(p, m, ctx.listen, zeitraum ? ctx.gj : null);
  // Geprüft wird gegen das ADR; andere Listen nur, wenn das ADR keinen Eintrag hat
  const gegen = hatBasis ? ["ADR"] : [...new Set(modi.map(m => st[m].liste ? m : "ADR"))];
  for (const m of gegen) info.push(...(st[m].info || []));
  if (p.quelle?.datumsart && p.datum) info.push(`Beförderungsdatum aus dem ${p.quelle.datumsart} übernommen`);
  if (zeitraum) info.push(`Jahresliste ohne Einzeldatum: Geschäftsjahr ${ctx.gj.name}`);
  else if (!p.datum) g("datum", "Beförderungsdatum fehlt oder ist nicht lesbar", true);
  else if (ctx.gj && (p.datum < ctx.gj.von || p.datum > ctx.gj.bis)) g("gj", `Datum ${datumDe(p.datum)} liegt außerhalb des Geschäftsjahres`, true);
  if (!p.richtung) g("richtung", "Nicht belegt, ob versendet oder empfangen", true);
  if (!p.verkehr?.length) g("verkehr", "Verkehrsträger nicht belegt", true);
  if (!p.un) g("un", "UN-Nummer fehlt oder ist nicht lesbar", true);
  for (const m of gegen) for (const x of st[m].gruende) g(x.code, x.text);
  // Wirksame Klasse: Beleg/Eingabe, sonst ADR Tabelle A. Vorgabe des Nutzers: Die Klasse nach ADR gilt für alle Verkehrsträger.
  // Nur wenn das ADR keinen Eintrag liefert, zählt die eigene Liste des Verkehrsträgers.
  const hk = hauptklasse(p.klasse), klasseJe = {}, adrKlasse = (basis.eintrag && hauptklasse(basis.eintrag.klasse)) || basis.fest?.klasse || "";
  for (const m of modi) klasseJe[m] = hatBasis ? hk || adrKlasse : (st[m].eintrag && hauptklasse(st[m].eintrag.klasse)) || st[m].fest?.klasse || hk;
  if (hk && !Object.values(klasseJe).includes(hk)) for (const m of modi) klasseJe[m] = hk;
  const offenKl = modi.filter(m => !klasseJe[m]);
  if (p.klasse && !hk) g("klasse_unlesbar", `Klasse „${p.klasse}“ ist keine Klasse nach 2.1.1.1 ADR`, true);
  else if (offenKl.length) g("klasse_fehlt", `Klasse nicht belegt (${hatBasis ? "ADR" : offenKl.map(m => VERKEHR[m].kurz).join(", ")}) – ${NN}`, true);
  const klasse = hk || modi.map(m => klasseJe[m]).find(Boolean) || adrKlasse;
  if (new Set(Object.values(klasseJe).filter(Boolean)).size > 1) g("klasse_modi", "Die Klasse unterscheidet sich zwischen den Verkehrsträgern");
  if (hatBasis && klasse) {
    const andere = modi.filter(m => m !== "ADR"); if (andere.length) info.push(`Klasse nach ADR gilt auch für ${andere.map(m => VERKEHR[m].kurz).join(", ")}`);
    for (const m of andere) { const k = [...new Set((st[m].eintrag ? [st[m].eintrag] : st[m].eintraege).map(e => hauptklasse(e.klasse)))]; if (k.length && !k.includes(klasse)) info.push(`Stoffliste ${VERKEHR[m].kurz} ${st[m].liste.ausgabe} nennt Klasse ${k.join(" / ")}, verwendet wird Klasse ${klasse}`); if (st[m].eintrag?.hinweis) info.push(`Stoffliste ${VERKEHR[m].kurz} ${st[m].liste.ausgabe}: „${st[m].eintrag.hinweis}“`); }
  }
  // Fehlende Angaben aus der Stoffliste ergänzen. Die Position selbst bleibt unverändert, die Herkunft wird mitgeführt.
  const ergaenzt = {};
  for (const f of ["klasse", "vg", "benennung"]) {
    if (p[f] || (p.hinweise || []).some(h => h.code === "unlesbar:" + f)) continue; // unlesbare Belegangabe nicht überdecken
    const m = (f === "klasse" && hatBasis ? ["ADR"] : modi).find(m => st[m].fest?.[f]);
    if (m) ergaenzt[f] = { wert: st[m].fest[f], quelle: listenName(st[m]), fundstelle: st[m].fundstelle };
  }
  // Menge
  const t = tonnen(p), e = EINHEITEN[p.einheit];
  if (!p.menge) g("menge", "Menge fehlt oder ist nicht lesbar", true);
  else if (Dez.von(p.menge).cmp(0) <= 0) g("menge", "Menge ist nicht größer als 0", true);
  if (p.menge && !e) g("einheit", p.einheitRoh ? `Einheit „${p.einheitRoh}“ ist nicht eindeutig` : "Einheit fehlt", true);
  if (e?.volumen !== undefined && !p.dichte) g("dichte", `Menge in ${p.einheit} ohne belegte Dichte – ${NN}`, true);
  if (e?.volumen !== undefined && p.dichte && klasse === "2") g("gas_liter", "Gase: Literangabe kann der Fassungsraum des Gefäßes sein – Masse prüfen");
  if (!p.mengenart) g("mengenart", "Nicht belegt, ob netto, brutto oder Nettoexplosivstoffmasse");
  if (!p.benennung && !ergaenzt.benennung) { if (hatBasis || modi.some(m => st[m].eintraege.length)) info.push("Benennung nicht belegt"); else g("benennung", "Benennung fehlt"); }
  if (p.art === "1136" && !(p.verkehr || []).includes("ADR")) g("art_1136", "1.1.3.6 ADR ohne Verkehrsträger Straße");
  if (ctx.duplikate?.has(p.id)) g("duplikat", `Möglicher doppelter Beleg (wie Nr. ${ctx.duplikate.get(p.id)})`);
  for (const h of p.hinweise || []) g(h.code, h.text, !!h.hart);
  const fp = fingerabdruck(p, st);
  const b = p.bestaetigung;
  const hart = G.some(x => x.hart);
  const bestaetigt = !!b && !hart && b.fp === fp && G.every(x => b.codes.includes(x.code));
  const geprueft = !G.length || bestaetigt;
  return { gruende: G, info, zeitraum, hart, status: geprueft ? "geprueft" : "offen", bestaetigt: bestaetigt && G.length > 0, t, klasse, klasseJe, vg: p.vg || ergaenzt.vg?.wert || "", benennung: p.benennung || ergaenzt.benennung?.wert || "", ergaenzt, stoffe: st, fp };
}
function fingerabdruck(p, st) {
  return JSON.stringify([p.datum, p.richtung, p.verkehr, p.un, p.klasse, p.vg, p.menge, p.einheit, p.mengenart, p.dichte, p.art,
    MODI.map(m => st[m] && (p.verkehr?.includes(m) || p.stoff?.[m]) ? [st[m].liste?.id, st[m].eintrag?.nr] : 0)]);
}
export function bestaetige(p, erg, notiz = "") {
  if (erg.hart) throw new Error("Position hat fehlende Pflichtangaben");
  p.bestaetigung = { zeit: new Date().toISOString(), fp: erg.fp, codes: erg.gruende.map(g => g.code), texte: erg.gruende.map(g => g.text), notiz };
}

/** Mögliche doppelte Belege: gleiche Belegnummer/Datum/UN/Menge/Einheit/Richtung. Die erste Position bleibt unmarkiert. */
export function findeDuplikate(pos) {
  const m = new Map(), dup = new Map();
  for (const p of [...pos].sort((a, b) => a.lfd - b.lfd)) {
    if (!p.un || !p.menge) continue;
    const k = [p.belegnr.trim().toLowerCase(), p.datum, p.un, p.menge, p.einheit, p.richtung, p.vg, p.belegnr.trim() && p.datum ? "" : p.benennung.trim().toLowerCase()].join("|");
    if (m.has(k)) dup.set(p.id, m.get(k)); else m.set(k, p.lfd);
  }
  return dup;
}
export function geschaeftsjahr(kunde, jahr) { // jahr = Kalenderjahr, in dem das Geschäftsjahr endet
  const s = kunde.gjBeginnMonat || 1, z = n => String(n).padStart(2, "0");
  const von = s === 1 ? `${jahr}-01-01` : `${jahr - 1}-${z(s)}-01`;
  const e = new Date(Date.UTC(jahr, s === 1 ? 12 : s - 1, 0));
  return { von, bis: e.toISOString().slice(0, 10), name: s === 1 ? String(jahr) : `${jahr - 1}/${jahr}` };
}
