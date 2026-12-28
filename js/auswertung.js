import { Dez, datumPlus } from "./dezimal.js";
import { KLASSENLISTE, MODI, MENGENARTEN, ARTEN, mengenstufe, PUNKTE, EINHEITEN } from "./regeln.js";
import { pruefe, jahreslisten, findeDuplikate, geschaeftsjahr } from "./pruefung.js";

/** „versendet inklusive empfangen“: Die Menge wurde versendet und empfangen, zählt also in beiden Spalten und mit beiden in der Summe (Vorgabe des Nutzers). */
const richtungen = p => p.richtung === "beides" ? ["versendet", "empfangen"] : [p.richtung];
function matrix(liste, klasseVon) {
  const k = {}, N = Dez.NULL;
  const neu = () => ({ versendet: N, empfangen: N, summe: N });
  const gesamt = neu(); const arten = new Set();
  for (const { p, e } of liste) {
    const kl = klasseVon(e); k[kl] ??= neu();
    for (const z of [k[kl], gesamt]) for (const r of richtungen(p)) { z[r] = z[r].plus(e.t); z.summe = z.summe.plus(e.t); }
    arten.add(p.mengenart || "?");
  }
  return { klassen: KLASSENLISTE.filter(x => k[x]).map(x => ({ klasse: x, ...k[x] })), gesamt, anzahl: liste.length,
    mischung: arten.size > 1 ? [...arten].map(a => MENGENARTEN[a] || "nicht belegt") : null, arten: [...arten].map(a => MENGENARTEN[a] || "nicht belegt") };
}
const block = l => ({ a: matrix(l, e => e.klasse), b: Object.fromEntries(MODI.map(m => [m, matrix(l.filter(x => x.p.verkehr.includes(m)), e => e.klasseJe[m])])) });

export function auswerten({ kunde, jahr, positionen, listen }) {
  const gj = geschaeftsjahr(kunde, jahr);
  const eigene = positionen.filter(p => p.kundeId === kunde.id && p.jahr === jahr).sort((a, b) => a.lfd - b.lfd);
  const duplikate = findeDuplikate(eigene);
  const jahresliste = jahreslisten(eigene);
  const alle = eigene.map(p => ({ p, e: pruefe(p, { listen, gj, duplikate, jahresliste }) }));
  const ok = alle.filter(x => x.e.status === "geprueft"), offen = alle.filter(x => x.e.status === "offen");
  const reg = ok.filter(x => x.p.art === "regulaer");
  const sonder = Object.fromEntries(["LQ", "EQ", "1136"].map(a => [a, block(ok.filter(x => x.p.art === a))]));
  const sonderAlle = ok.filter(x => x.p.art !== "regulaer");
  const nurLuft = l => l.filter(x => x.p.verkehr.every(m => m === "IATA"));
  const ohneLuft = l => l.filter(x => x.p.verkehr.some(m => m !== "IATA"));
  const sum = l => l.reduce((s, x) => richtungen(x.p).reduce(y => y.plus(x.e.t), s), Dez.NULL);
  const stufeT = sum(ohneLuft(reg)), stufeMitC = stufeT.plus(sum(ohneLuft(sonderAlle)));
  // verwendete Regelwerksausgaben
  const ausg = new Map();
  for (const { p, e } of alle) for (const m of p.verkehr) { const l = e.stoffe[m]?.liste; const basis = !l && e.stoffe.ADR?.eintraege.length ? e.stoffe.ADR.liste : null; const k = m + "|" + (l ? l.id : basis ? "ADR:" + basis.id : ""); const a = ausg.get(k) || { modus: m, liste: l, basis, anzahl: 0 }; a.anzahl++; ausg.set(k, a); }
  return {
    kunde, jahr, gj, frist: datumPlus(datumPlus(gj.bis, { tage: 1 }), { monate: 6, tage: -1 }),
    alle, ok, offen, duplikate, regulaer: block(reg), sonder, sonderGesamt: block(sonderAlle),
    stufe: { t: stufeT, text: mengenstufe(stufeT).text, tMitC: stufeMitC, textMitC: mengenstufe(stufeMitC).text, klassen: matrix(ohneLuft(reg), e => e.klasse),
      luft: sum(nurLuft(reg)), luftC: sum(nurLuft(sonderAlle)), luftKombiniert: sum(reg.filter(x => x.p.verkehr.includes("IATA") && x.p.verkehr.length > 1)) },
    ausgaben: [...ausg.values()]
  };
}

/** Mehrjahresvergleich: Auswertungen der App, sonst Nutzereingaben aus kunde.historie */
export function mehrjahre({ kunde, positionen, listen, bis }) {
  const j = new Map();
  for (const h of kunde.historie || []) {
    if (!h.jahr || !h.t || h.jahr > bis) continue;
    const z = j.get(h.jahr) || { jahr: h.jahr, eingabe: true, klassen: {}, gesamt: null };
    if (h.klasse === "gesamt") z.gesamt = Dez.von(h.t); else z.klassen[h.klasse] = (z.klassen[h.klasse] || Dez.NULL).plus(h.t);
    j.set(h.jahr, z);
  }
  for (const z of j.values()) z.gesamt ??= Object.values(z.klassen).reduce((a, b) => a.plus(b), Dez.NULL);
  for (const jahr of new Set(positionen.filter(p => p.kundeId === kunde.id && p.jahr <= bis).map(p => p.jahr))) {
    const a = auswerten({ kunde, jahr, positionen, listen });
    j.set(jahr, { jahr, eingabe: false, offen: a.offen.length, gesamt: a.regulaer.a.gesamt.summe, klassen: Object.fromEntries(a.regulaer.a.klassen.map(k => [k.klasse, k.summe])) });
  }
  return [...j.values()].sort((a, b) => a.jahr - b.jahr);
}

/** Punkteberechnung 1.1.3.6 ADR je Beförderungseinheit (Kennung + Datum). Ordnet nichts zu, rechnet nur. */
export function punkte(alle) {
  const g = new Map();
  for (const x of alle) {
    const { p } = x;
    if (!p.befoerderungseinheit || !p.datum || !p.verkehr.includes("ADR") || p.art === "LQ" || p.art === "EQ") continue;
    const k = p.befoerderungseinheit.trim() + "|" + p.datum; (g.get(k) || g.set(k, []).get(k)).push(x);
  }
  return [...g].map(([k, xs]) => {
    const [einheit, datum] = k.split("|"); const probleme = []; let summe = Dez.NULL, null0 = false; const kat = {}; const quellen = new Set();
    const zeilen = xs.map(({ p, e }) => {
      const s = e.stoffe.ADR, bk = s?.eintrag?.bk, r = PUNKTE[s?.liste?.ausgabe], eh = EINHEITEN[p.einheit];
      const fehler = m => { probleme.push(`Nr. ${p.lfd}: ${m}`); return { p, fehler: m }; };
      if (!s?.eintrag) return fehler("kein eindeutiger Eintrag in der Stoffliste ADR");
      if (!bk) return fehler("keine Beförderungskategorie in der Stoffliste ADR");
      if (!r) return fehler(`Faktoren für ADR ${s.liste.ausgabe} nicht hinterlegt`);
      if (!eh || !p.menge) return fehler("Menge oder Einheit fehlt");
      if (p.mengenart === "brutto" || !p.mengenart) return fehler("Bruttomenge oder Mengenart nicht belegt");
      if (e.klasse === "1" && p.mengenart !== "nem") return fehler("Klasse 1: Nettoexplosivstoffmasse nötig");
      quellen.add(r.quelle);
      const kk = bk === "1" && r.fussnoteA.includes(p.un) ? "1a" : bk;
      const m = Dez.von(p.menge), menge = eh.masse !== undefined ? m.durch10(eh.masse).mal(1000) : eh.volumen >= 0 ? m.durch10(eh.volumen) : m.mal(1000);
      kat[kk] = (kat[kk] || Dez.NULL).plus(menge);
      const f = r.bk[kk].faktor; if (f === null) null0 = true;
      const pkt = f === null ? null : menge.mal(f); if (pkt) summe = summe.plus(pkt);
      return { p, bk: kk, menge, einheit: eh.masse !== undefined ? "kg" : "l", faktor: f, punkte: pkt, regel: r };
    });
    const zaehlend = Object.keys(kat).filter(x => x !== "4"); let ok = null;
    if (!probleme.length) {
      if (null0) ok = false;
      else if (zaehlend.length === 1) ok = kat[zaehlend[0]].cmp(zeilen.find(z => z.bk === zaehlend[0]).regel.bk[zaehlend[0]].max) <= 0; // 1.1.3.6.3
      else ok = summe.cmp(1000) <= 0; // 1.1.3.6.4
    }
    return { einheit, datum, zeilen, summe, ok, null0, probleme, quellen: [...quellen] };
  });
}
export const artName = a => ARTEN[a];
