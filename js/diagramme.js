// Eigene SVG-Diagramme (ohne Bibliothek), als PNG speicherbar.
import { Dez } from "./dezimal.js";
import { KLASSENLISTE, MODI, VERKEHR } from "./regeln.js";
const FARBE = { versendet: "#257de0", empfangen: "#f47230", eins: "#257de0", eingabe: "#9dc8f7" };
// feste Farbe je Klasse (Farbe folgt der Klasse, nicht dem Rang); Beschriftung steht immer zusätzlich dabei
export const KLASSENFARBE = Object.fromEntries(KLASSENLISTE.map((k, i) => [k, ["#6b7280", "#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647", "#1757ac", "#a3480f", "#00705a", "#8a5f00"][i]]));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.g || 13}" fill="${o.f || "#191919"}" text-anchor="${o.a || "start"}" font-weight="${o.b ? 600 : 400}">${esc(s)}</text>`;
const rahmen = (w, h, titel, unter, inhalt) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(titel)}" font-family="Helvetica Neue, Arial, sans-serif"><rect width="${w}" height="${h}" fill="#fff"/>${T(24, 32, titel, { g: 18, b: 1 })}${unter ? T(24, 53, unter, { f: "#666", g: 13 }) : ""}${inhalt}</svg>`;
const schritt = m => { if (m <= 0) return 1; const e = 10 ** Math.floor(Math.log10(m / 4)); return [1, 2, 5, 10].map(x => x * e).find(s => m / s <= 5); };
const achsZahl = v => v.toLocaleString("de-DE", { maximumFractionDigits: 6 });

/** gruppen: [{name, werte:[{t:Dez, farbe, name}]}] – waagerechte Balken, damit jeder Zahlenwert Platz hat */
function balken(titel, unter, gruppen, legende) {
  const w = 900, links = 170, rechts = 130, oben = legende ? 92 : 72, bh = 18, je = Math.max(...gruppen.map(g => g.werte.length)), gh = je * (bh + 2) + 16;
  const h = oben + gruppen.length * gh + 44, max = Math.max(...gruppen.flatMap(g => g.werte.map(x => x.t.zahl())), 0), s = schritt(max), oberst = Math.max(s, Math.ceil(max / s - 1e-9) * s), X = v => links + v / oberst * (w - links - rechts);
  let o = "";
  if (legende) { let x = 24; for (const [n, f] of legende) { o += `<rect x="${x}" y="68" width="12" height="12" rx="2" fill="${f}"/>` + T(x + 18, 79, n); x += 40 + n.length * 7.5; } }
  for (let i = 0; i * s <= oberst * 1.0001; i++) { const x = X(i * s); o += `<line x1="${x}" y1="${oben}" x2="${x}" y2="${h - 36}" stroke="${i ? "#e6e6e6" : "#999"}"/>` + T(x, h - 18, achsZahl(+(i * s).toPrecision(12)), { a: "middle", f: "#666", g: 12 }); }
  gruppen.forEach((g, i) => {
    const y = oben + i * gh + 8; o += T(links - 12, y + (g.werte.length * (bh + 2)) / 2 + 4, g.name, { a: "end" });
    g.werte.forEach((v, k) => { const b = X(v.t.zahl()) - links, yy = y + k * (bh + 2), r = Math.min(4, b / 2);
      if (b > 0) o += `<path d="M${links} ${yy}h${b - r}q${r} 0 ${r} ${r}v${bh - 2 * r}q0 ${r} ${-r} ${r}h${-(b - r)}z" fill="${v.farbe}"><title>${esc(g.name + " " + v.name + ": " + v.t.de(3) + " t")}</title></path>`;
      o += T(links + b + 7, yy + 13.5, v.t.de(3) + " t", { g: 12, f: "#444" }); });
  });
  return { svg: rahmen(w, h, titel, unter, o), w, h };
}
const leer = (titel, unter) => ({ svg: rahmen(900, 130, titel, unter, T(24, 95, "Keine geprüften Mengen vorhanden.", { f: "#666" })), w: 900, h: 130, leer: true });
const VL = [["versendet", FARBE.versendet], ["empfangen", FARBE.empfangen]];
const paar = z => ["versendet", "empfangen"].map(r => ({ t: z[r], farbe: FARBE[r], name: r }));

export const klassenBalken = (m, titel, unter) => m.klassen.length ? balken(titel, unter, m.klassen.map(k => ({ name: "Klasse " + k.klasse, werte: paar(k) })), VL) : leer(titel, unter);
export function verkehrBalken(bl, titel, unter) {
  const g = MODI.filter(m => bl.b[m].anzahl).map(m => ({ name: VERKEHR[m].name, werte: [{ t: bl.b[m].gesamt.summe, farbe: FARBE.eins, name: "" }] }));
  return g.length ? balken(titel, unter, g) : leer(titel, unter);
}
/** Anteil in Prozent, exakt aus ganzen Zahlen, eine Nachkommastelle */
export function prozent(t, g) {
  if (g.istNull) return "0,0"; const s = Math.max(t.s, g.s), a = t.n * 10n ** BigInt(s - t.s), b = g.n * 10n ** BigInt(s - g.s);
  return new Dez((a * 2000n + b) / (2n * b), 1).de(1);
}
export function klassenTorte(m, titel, unter) {
  if (m.gesamt.summe.istNull) return leer(titel, unter);
  const w = 900, h = Math.max(380, 110 + m.klassen.length * 26), cx = 220, cy = h / 2 + 24, R = 135, g = m.gesamt.summe.zahl(); let a = -Math.PI / 2, o = "";
  m.klassen.forEach((k, i) => {
    const f = k.summe.zahl() / g, b = a + f * 2 * Math.PI, P = (r, v) => `${(cx + r * Math.cos(v)).toFixed(2)} ${(cy + r * Math.sin(v)).toFixed(2)}`, pr = prozent(k.summe, m.gesamt.summe) + " %";
    if (f > .9999) o += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${KLASSENFARBE[k.klasse]}"/>`;
    else if (f > 0) o += `<path d="M${cx} ${cy}L${P(R, a)}A${R} ${R} 0 ${f > .5 ? 1 : 0} 1 ${P(R, b)}Z" fill="${KLASSENFARBE[k.klasse]}" stroke="#fff" stroke-width="2"/>`;
    const mi = (a + b) / 2; if (f > .035) o += T(cx + (R + 24) * Math.cos(mi), cy + (R + 18) * Math.sin(mi) + 4, "Kl. " + k.klasse, { a: Math.cos(mi) > .2 ? "start" : Math.cos(mi) < -.2 ? "end" : "middle", g: 12 });
    const y = 98 + i * 26; o += `<rect x="470" y="${y - 11}" width="13" height="13" rx="2" fill="${KLASSENFARBE[k.klasse]}"/>` + T(492, y, "Klasse " + k.klasse) + T(690, y, pr, { a: "end", b: 1 }) + T(840, y, k.summe.de(3) + " t", { a: "end", f: "#444" });
    a = b;
  });
  return { svg: rahmen(w, h, titel, unter, o), w, h };
}
export function jahreGesamt(jahre, titel) {
  const eing = jahre.some(j => j.eingabe), g = jahre.map(j => ({ name: String(j.jahr), werte: [{ t: j.gesamt, farbe: j.eingabe ? FARBE.eingabe : FARBE.eins, name: "" }] }));
  return g.length ? balken(titel, "Gesamtmenge regulärer Beförderungen in Tonnen", g, eing ? [["in der App ausgewertet", FARBE.eins], ["Nutzereingabe", FARBE.eingabe]] : null) : leer(titel, "");
}
/** Menge je Klasse über die Jahre: ein kleines Feld je Klasse statt 13 Farben in einem Diagramm */
export function jahreKlassen(jahre, titel) {
  const kl = KLASSENLISTE.filter(k => jahre.some(j => j.klassen[k] && !j.klassen[k].istNull)); if (!kl.length) return leer(titel, "");
  const sp = 2, fw = 420, z = 22, fh = 44 + jahre.length * z, w = 900, h = 70 + Math.ceil(kl.length / sp) * fh + 10; let o = "";
  const max = Math.max(...kl.flatMap(k => jahre.map(j => j.klassen[k]?.zahl() || 0)));
  kl.forEach((k, i) => { const x = 24 + i % sp * (fw + 16), y = 74 + Math.floor(i / sp) * fh; o += T(x, y + 14, "Klasse " + k, { b: 1 });
    jahre.forEach((j, n) => { const t = j.klassen[k], yy = y + 24 + n * z, b = t ? t.zahl() / max * (fw - 170) : 0; o += T(x + 38, yy + 13, j.jahr, { a: "end", g: 12, f: "#444" }) + (b > 0 ? `<rect x="${x + 48}" y="${yy}" width="${b}" height="17" rx="${Math.min(3, b / 2)}" fill="${j.eingabe ? FARBE.eingabe : FARBE.eins}"/>` : "") + T(x + 54 + b, yy + 13, t ? t.de(3) + " t" : j.eingabe ? "keine Angabe" : "0,000 t", { g: 12, f: "#444" }); }); });
  return { svg: rahmen(w, h, titel, "Gleicher Maßstab in allen Feldern" + (jahre.some(j => j.eingabe) ? "; heller Balken = Nutzereingabe" : ""), o), w, h };
}
export async function alsPng(d, f = 2) {
  const img = new Image(), u = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(d.svg); img.src = u; await img.decode();
  const c = document.createElement("canvas"); c.width = d.w * f; c.height = d.h * f; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, nein) => c.toBlob(b => b ? ok(b) : nein(new Error("PNG konnte nicht erzeugt werden")), "image/png"));
}
/** Alle Diagramme einer Auswertung */
export function alleDiagramme(a, jahre) {
  const n = `${a.kunde.name}, Geschäftsjahr ${a.gj.name}`, C = "Abschnitt C (LQ, EQ, 1.1.3.6 ADR)";
  return [
    { id: "klassen", titel: "Reguläre Beförderungen: Tonnen je Klasse", ...klassenBalken(a.regulaer.a, "Reguläre Beförderungen: Tonnen je Klasse", n) },
    { id: "torte", titel: "Reguläre Beförderungen: Anteile der Klassen", ...klassenTorte(a.regulaer.a, "Reguläre Beförderungen: Anteile der Klassen", n) },
    { id: "verkehr", titel: "Reguläre Beförderungen: Tonnen je Verkehrsträger", ...verkehrBalken(a.regulaer, "Reguläre Beförderungen: Tonnen je Verkehrsträger", "Sendungen mit mehreren Verkehrsträgern erscheinen bei jedem Verkehrsträger") },
    { id: "abschnitt_c", titel: "Abschnitt C (LQ, EQ, 1.1.3.6 ADR): Tonnen je Klasse", ...klassenBalken(a.sonderGesamt.a, C + ": Tonnen je Klasse", "Nicht in den regulären Mengen enthalten") },
    { id: "jahre_gesamt", titel: "Mehrjahresvergleich: Gesamtmenge", ...jahreGesamt(jahre, "Mehrjahresvergleich: Gesamtmenge") },
    { id: "jahre_klassen", titel: "Mehrjahresvergleich: Menge je Klasse", ...jahreKlassen(jahre, "Mehrjahresvergleich: Menge je Klasse") }
  ];
}
