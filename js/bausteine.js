// Textbausteine für den Bericht. Die App bringt keine Texte mit: Sie stammen aus einer Datei des Nutzers oder aus seiner Eingabe und liegen nur auf dem Gerät.
export const ORTE = { 1: "Abschnitt 1 (Unternehmen)", 5: "Abschnitt 5 (Sonstige Angaben)", 6: "Abschnitt 6 (1.10.3 ADR)" };
export const PLATZHALTER = { Firma: "Name des Kunden", Anschrift: "Anschrift des Kunden", Ort: "PLZ und Ort des Kunden", Jahr: "Geschäftsjahr", Folgejahr: "nächstes Geschäftsjahr", Gefahrgutbeauftragter: "Name laut Briefkopf", Beratungsfirma: "Firma laut Briefkopf" };
const FELD = { Gefahrgutbeauftragter: "Name des Gefahrgutbeauftragten", Beratungsfirma: "Firma des Gefahrgutbeauftragten" };

export function werte({ kunde: k, profil: pr, jahr, folgejahr }) {
  return { Firma: k.name, Anschrift: k.strasse && k.ort ? `${k.strasse}, ${k.ort}` : "", Ort: k.ort, Jahr: jahr, Folgejahr: folgejahr, Gefahrgutbeauftragter: pr?.gbName, Beratungsfirma: pr?.firma };
}
/** Platzhalter {Firma} … einsetzen. Unbelegtes wird [ERGÄNZEN: …], unbekannte Platzhalter ebenso. */
export const einsetzen = (t, w) => String(t).replace(/\{([A-Za-zÄÖÜäöüß]+)\}/g, (_, n) => String(w[n] ?? "").trim() || `[ERGÄNZEN: ${FELD[n] || PLATZHALTER[n] || n}]`);
/** Text in Läufe zerlegen: [ERGÄNZEN: …] und [BITTE PRÜFEN: …] werden gelb */
export const laeufe = t => t.split(/(\[(?:ERGÄNZEN|BITTE PRÜFEN):[^\]]*\])/).filter(Boolean).map(x => /^\[(ERGÄNZEN|BITTE PRÜFEN):/.test(x) ? { t: x, gelb: true } : { t: x });

const KAST = /\[([ xX])\]\s*([^[]*)/g;
const kaesten = z => { const i = z.search(/\[[ xX]\]/); return i < 0 ? null : { vor: z.slice(0, i).replace(/:\s*$/, "").trim(), k: [...z.slice(i).matchAll(KAST)].map(m => ({ an: m[1] !== " ", name: m[2].trim() })) }; };
/** Ankreuzfelder eines Textes, fortlaufend gezählt */
export const felder = t => String(t).split("\n").flatMap(z => { const k = kaesten(z); return k ? k.k.map(x => ({ an: x.an, name: [k.vor, x.name].filter(Boolean).join(" – ") })) : []; });
export const umschalten = (t, nr) => { let i = 0; return String(t).replace(/\[([ xX])\]/g, (m, x) => i++ === nr ? (x === " " ? "[x]" : "[ ]") : m); };

/** Text eines Bausteins als Berichtsblöcke: „- “ = Aufzählung, „[x] Text“ = Ankreuzzeile, „Name: [x] A [ ] B“ = Ankreuztabelle */
export function bloecke(text, w) {
  const o = [];
  for (const roh of String(text).trim().split(/\n+/)) {
    const z = einsetzen(roh.trim(), w), l = o.at(-1), k = kaesten(z), x = b => ({ t: b.an ? "X" : "–", mitte: true, b: b.an });
    if (!z) continue;
    if (/^[-•] /.test(z)) { if (l?.typ === "liste") l.punkte.push(laeufe(z.slice(2).trim())); else o.push({ typ: "liste", punkte: [laeufe(z.slice(2).trim())] }); continue; }
    if (k) {
      const matrix = !!k.vor, art = matrix ? "m:" + k.k.map(b => b.name).join("|") : "e"; let t = l?.art === art ? l : null;
      if (!t) o.push(t = { typ: "tab", art, breiten: matrix ? [40, ...k.k.map(() => 60 / k.k.length)] : [85, 15], kopf: matrix ? ["", ...k.k.map(b => ({ t: b.name, mitte: true }))] : null, zeilen: [] });
      if (matrix) t.zeilen.push([k.vor, ...k.k.map(x)]); else for (const b of k.k) t.zeilen.push([b.name, x(b)]);
      continue;
    }
    o.push({ typ: "p", runs: laeufe(z) });
  }
  return o;
}

const FORMAT = "gefahrgut-textbausteine";
const sauber = b => ({ id: b.id, titel: b.titel.trim(), variante: String(b.variante || "Allgemein").trim(), ort: ORTE[b.ort] ? String(b.ort) : "5", text: b.text.trim(), pruefen: b.pruefen !== false, hinweis: String(b.hinweis || "").trim() });
export function lies(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error("Die Datei ist keine gültige Bausteindatei (nicht lesbar)."); }
  if (j?.format !== FORMAT || !Array.isArray(j.bausteine)) throw new Error(j?.format === "gefahrgut-jahresbericht" ? "Das ist eine Sicherung. Bitte unter „Einstellungen“ einspielen." : "Die Datei enthält keine Textbausteine dieser App.");
  if (j.bausteine.some(b => !b || [b.id, b.titel, b.text].some(x => typeof x !== "string" || !x.trim()))) throw new Error("Die Bausteindatei ist unvollständig.");
  return j.bausteine.map(sauber);
}
export const schreibe = l => JSON.stringify({ format: FORMAT, version: 1, bausteine: l }, null, 1);
/** Neue dazu, vorhandene (gleiche Kennung) nur auf Wunsch ersetzen */
export function mische(alt, neu, ersetzen) {
  const m = new Map(alt.map(b => [b.id, b])); let dazu = 0, ersetzt = 0;
  for (const b of neu) if (!m.has(b.id)) { m.set(b.id, b); dazu++; } else if (ersetzen) { m.set(b.id, b); ersetzt++; }
  return { liste: [...m.values()], dazu, ersetzt };
}
