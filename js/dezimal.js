// Exakte Dezimalrechnung (BigInt) – keine Gleitkommafehler an den Stufengrenzen.
export class Dez {
  constructor(n, s = 0) { // Wert = n / 10^s
    while (s > 0 && n % 10n === 0n) { n /= 10n; s--; }
    this.n = n; this.s = s;
  }
  static von(x) {
    if (x instanceof Dez) return x;
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(x).trim());
    if (!m) throw new Error("Keine Dezimalzahl: " + x);
    const f = m[3] || "";
    const n = BigInt(m[2] + f);
    return new Dez(m[1] ? -n : n, f.length);
  }
  static get NULL() { return new Dez(0n); }
  plus(o) { o = Dez.von(o); const s = Math.max(this.s, o.s); return new Dez(this.n * 10n ** BigInt(s - this.s) + o.n * 10n ** BigInt(s - o.s), s); }
  minus(o) { o = Dez.von(o); return this.plus(new Dez(-o.n, o.s)); }
  mal(o) { o = Dez.von(o); return new Dez(this.n * o.n, this.s + o.s); }
  durch10(k) { return new Dez(this.n, this.s + k); } // ÷ 10^k
  cmp(o) { const d = this.minus(o).n; return d < 0n ? -1 : d > 0n ? 1 : 0; }
  get istNull() { return this.n === 0n; }
  toString() {
    const neg = this.n < 0n; let z = (neg ? -this.n : this.n).toString();
    if (this.s) { z = z.padStart(this.s + 1, "0"); z = z.slice(0, -this.s) + "." + z.slice(-this.s); }
    return (neg ? "-" : "") + z;
  }
  zahl() { return Number(this.toString()); } // nur für Zeichnungen (Balkenlänge), nie für Summen
  // kaufmännisch gerundete Anzeige, deutsch
  de(stellen = 3) {
    let n = this.n < 0n ? -this.n : this.n;
    if (this.s > stellen) { const t = 10n ** BigInt(this.s - stellen); n = (n + t / 2n) / t; } else n *= 10n ** BigInt(stellen - this.s);
    let z = n.toString().padStart(stellen + 1, "0");
    const g = stellen ? z.slice(0, -stellen) : z, f = stellen ? "," + z.slice(-stellen) : "";
    return (this.n < 0n && n !== 0n ? "-" : "") + g.replace(/\B(?=(\d{3})+$)/g, ".") + f;
  }
  // alle belegten Stellen, deutsch
  deVoll() { return this.de(this.s); }
}

/** Zahl aus Text lesen. format: "de" (1.234,567), "en" (1,234.567) oder "auto".
 *  Ergebnis {wert: "1234.567" | null, mehrdeutig: bool} – im Zweifel null statt raten. */
export function parseZahl(text, format = "de") {
  if (text === null || text === undefined) return { wert: null, mehrdeutig: false };
  if (typeof text === "number") {
    if (!Number.isFinite(text)) return { wert: null, mehrdeutig: false };
    let s = String(Number(text.toPrecision(15)));
    if (/e/i.test(s)) s = Number(s).toFixed(20).replace(/\.?0+$/, "");
    return { wert: s, mehrdeutig: false };
  }
  let t = String(text).trim().replace(/[\s\u00a0\u202f\u2009'’]/g, "");
  if (!t) return { wert: null, mehrdeutig: false };
  const m = (a, b) => t.replaceAll(a, "").replace(b, ".");
  const gruppeDe = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/, gruppeEn = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;
  let wert = null, mehrdeutig = false;
  if (/^-?\d+$/.test(t)) wert = t;
  else if (format === "en") {
    if (gruppeEn.test(t) || /^-?\d+\.\d+$/.test(t)) wert = m(",", ".");
  } else {
    if (gruppeDe.test(t)) { wert = m(".", ","); if (format === "auto" && /^-?\d{1,3}\.\d{3}$/.test(t)) mehrdeutig = true; }
    else if (/^-?\d+,\d+$/.test(t)) wert = t.replace(",", ".");
    else if (/^-?\d+\.\d+$/.test(t)) wert = t; // z. B. 12.5 – kann keine Tausendergruppe sein
    else if (format === "auto" && gruppeEn.test(t)) wert = m(",", ".");
  }
  return { wert: wert === null ? null : Dez.von(wert).toString(), mehrdeutig };
}

export function parseDatum(x) {
  if (x === null || x === undefined || x === "") return "";
  let j, m, t;
  if (x instanceof Date) { if (isNaN(x)) return ""; j = x.getUTCFullYear(); m = x.getUTCMonth() + 1; t = x.getUTCDate(); }
  else {
    const s = String(x).trim(); let r;
    if ((r = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})(?:\D.*)?$/.exec(s))) { t = +r[1]; m = +r[2]; j = +r[3]; if (r[3].length === 2) j += 2000; }
    else if ((r = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s))) { j = +r[1]; m = +r[2]; t = +r[3]; }
    else return ""; // z. B. 05/06/2026 ist nicht eindeutig
  }
  const d = new Date(Date.UTC(j, m - 1, t));
  if (j < 1990 || j > 2100 || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== t) return "";
  return d.toISOString().slice(0, 10);
}
export const datumDe = iso => iso ? iso.split("-").reverse().join(".") : "";
export function datumPlus(iso, { monate = 0, tage = 0 }) {
  const [j, m, t] = iso.split("-").map(Number);
  let d = new Date(Date.UTC(j, m - 1 + monate, 1));
  const max = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(t, max)); d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}
