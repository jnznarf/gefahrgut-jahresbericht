// Feste Regeln. Quelle sind ausschließlich die vom Nutzer bereitgestellten Texte (GbV, ADR 2025, ADR 2027).
import { Dez } from "./dezimal.js";

export const NICHT_NACHSCHLAGBAR = "kann ich nicht nachschlagen – bitte prüfen";
export const VERKEHR = {
  ADR: { kurz: "ADR", name: "Straße (ADR)" }, RID: { kurz: "RID", name: "Eisenbahn (RID)" },
  ADN: { kurz: "ADN", name: "Binnenschiff (ADN)" }, IMDG: { kurz: "IMDG-Code", name: "See (IMDG-Code)" },
  IATA: { kurz: "IATA-DGR", name: "Luft (IATA-DGR)" }
};
export const MODI = Object.keys(VERKEHR);
export const ARTEN = { regulaer: "regulär", LQ: "LQ (begrenzte Mengen)", EQ: "EQ (freigestellte Mengen)", "1136": "1.1.3.6 ADR" };
export const MENGENARTEN = { netto: "netto", brutto: "brutto", nem: "Nettoexplosivstoffmasse" };
export const RICHTUNGEN = { versendet: "versendet", empfangen: "empfangen", beides: "versendet inklusive empfangen" };
// Umrechnung: Masse → Faktor als Zehnerpotenz nach Tonnen; Volumen → Zehnerpotenz nach Litern
export const EINHEITEN = {
  kg: { masse: 3 }, t: { masse: 0 }, g: { masse: 6 },
  l: { volumen: 0 }, ml: { volumen: 3 }, "m³": { volumen: -3 }
};

// Klassen und Benennungen: ADR 2.1.1.1 (Ausgaben 2025 und 2027 wortgleich)
export const KLASSEN = {
  "1": "Explosive Stoffe und Gegenstände mit Explosivstoff", "2": "Gase", "3": "Entzündbare flüssige Stoffe",
  "4.1": "Entzündbare feste Stoffe, selbstzersetzliche Stoffe, polymerisierende Stoffe und desensibilisierte explosive feste Stoffe",
  "4.2": "Selbstentzündliche Stoffe", "4.3": "Stoffe, die in Berührung mit Wasser entzündbare Gase entwickeln",
  "5.1": "Entzündend (oxidierend) wirkende Stoffe", "5.2": "Organische Peroxide", "6.1": "Giftige Stoffe",
  "6.2": "Ansteckungsgefährliche Stoffe", "7": "Radioaktive Stoffe", "8": "Ätzende Stoffe",
  "9": "Verschiedene gefährliche Stoffe und Gegenstände"
};
export const KLASSENLISTE = Object.keys(KLASSEN).sort((a, b) => a - b); // Reihenfolge des ADR: 1, 2, 3, 4.1 …
/** „1.4S“ → 1, „2.1“ → 2, „3 (8)“ → 3; Unbekanntes → "" */
export function hauptklasse(k) {
  const m = /^(?:klasse\s*)?(\d(?:\.\d)?)(?!\d)/i.exec(String(k ?? "").trim().replace(",", "."));
  if (!m) return "";
  const v = m[1];
  if (KLASSEN[v]) return v;
  return /^(1\.[1-6]|2\.[1-3])$/.test(v) ? v[0] : "";
}

// § 8 Abs. 5 Satz 2 Nr. 2 GbV
export const STUFEN = [
  { bis: "5", text: "bis 5 t" }, { bis: "50", text: "mehr als 5 bis 50 t" },
  { bis: "1000", text: "mehr als 50 bis 1.000 t" }, { bis: null, text: "mehr als 1.000 t" }
];
export const mengenstufe = t => STUFEN.find(s => s.bis === null || Dez.von(t).cmp(s.bis) <= 0);

// 1.1.3.6.3 / 1.1.3.6.4 ADR – je Ausgabe, weil ADR 2027 die Fußnote a) gestrichen hat
const BK = {
  "0": { max: "0", faktor: null }, "1": { max: "20", faktor: "50" }, "2": { max: "333", faktor: "3" },
  "3": { max: "1000", faktor: "1" }, "4": { max: null, faktor: "0" }
};
export const PUNKTE = {
  "2025": { quelle: "ADR 2025, 1.1.3.6.3 und 1.1.3.6.4", bk: { ...BK, "1a": { max: "50", faktor: "20" } },
    fussnoteA: ["0081", "0082", "0084", "0241", "0331", "0332", "0482", "1005", "1017"] },
  "2027": { quelle: "ADR 2027, 1.1.3.6.3 und 1.1.3.6.4 (Fußnote a) gestrichen)", bk: BK, fussnoteA: [] }
};
export const PUNKTE_MENGE = "Nach 1.1.3.6.3 ADR gilt: Gegenstände Gesamtmasse in kg ohne Verpackung (Klasse 1: Nettomasse des explosiven Stoffes in kg); feste Stoffe, verflüssigte, tiefgekühlt verflüssigte und gelöste Gase Nettomasse in kg; flüssige Stoffe Gesamtmenge in Litern; verdichtete und adsorbierte Gase sowie Chemikalien unter Druck mit Wasser ausgeliterter Fassungsraum des Gefäßes in Litern.";
