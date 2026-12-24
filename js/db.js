// Lokale Datenhaltung (IndexedDB). Der API-Schlüssel liegt im Speicher „geheim“ und ist nie Teil einer Sicherung.
const NAME = "gefahrgut-jahresbericht", VERSION = 1;
export const STORES = ["kunden", "berichte", "positionen", "belege", "dateien", "stofflisten", "profile", "wissen", "einstellungen"];
let dbP;
function oeffnen() {
  return dbP ??= new Promise((ok, nein) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => { for (const s of [...STORES, "geheim"]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: "id" }); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = () => nein(r.error);
  });
}
async function tx(stores, modus, f) {
  const d = await oeffnen();
  return new Promise((ok, nein) => {
    const t = d.transaction(stores, modus); let erg;
    t.oncomplete = () => ok(erg); t.onerror = () => nein(t.error); t.onabort = () => nein(t.error || new Error("Speichern abgebrochen"));
    const r = f(t); if (r instanceof IDBRequest) r.onsuccess = () => { erg = r.result; };
  });
}
export const alle = s => tx(s, "readonly", t => t.objectStore(s).getAll());
export const hole = (s, id) => tx(s, "readonly", t => t.objectStore(s).get(id));
export const speichere = (s, ...objekte) => tx(s, "readwrite", t => { for (const o of objekte) t.objectStore(s).put(o); });
export const loesche = (s, ...ids) => tx(s, "readwrite", t => { for (const i of ids) t.objectStore(s).delete(i); });
/** Mehrere Änderungen in einer Transaktion: [{store, put:[…], del:[…]}] */
export const gemeinsam = a => tx([...new Set(a.map(x => x.store))], "readwrite", t => { for (const x of a) { for (const o of x.put || []) t.objectStore(x.store).put(o); for (const i of x.del || []) t.objectStore(x.store).delete(i); } });
export const allesLoeschen = (mitGeheim = false) => { const s = mitGeheim ? [...STORES, "geheim"] : STORES; return tx(s, "readwrite", t => { for (const x of s) t.objectStore(x).clear(); }); };

const b64 = buf => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
const ein = (k, v) => v instanceof ArrayBuffer ? { __b64: b64(v) } : v;
const aus = (k, v) => v && typeof v === "object" && typeof v.__b64 === "string" ? unb64(v.__b64) : v;

/** Sicherung als Blob. Datensätze werden einzeln umgewandelt, damit große Belege nicht als ein Riesentext im Speicher liegen. */
export async function sichern() {
  const teile = [`{"format":"gefahrgut-jahresbericht","version":1,"erstellt":${JSON.stringify(new Date().toISOString())},"stores":{`];
  const d = await oeffnen();
  for (const [i, s] of STORES.entries()) {
    teile.push(`${i ? "," : ""}${JSON.stringify(s)}:[`);
    const ids = await new Promise((ok, nein) => { const r = d.transaction(s).objectStore(s).getAllKeys(); r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
    for (const [k, id] of ids.entries()) teile.push(new Blob([(k ? "," : "") + JSON.stringify(await hole(s, id), ein)]));
    teile.push("]");
  }
  teile.push("}}");
  return new Blob(teile, { type: "application/json" });
}
export function pruefeSicherung(text) {
  let j; try { j = JSON.parse(text, aus); } catch { throw new Error("Die Datei ist keine gültige Sicherung (JSON nicht lesbar)."); }
  if (j?.format !== "gefahrgut-jahresbericht" || !j.stores) throw new Error("Die Datei ist keine Sicherung dieser App.");
  if (j.version !== 1) throw new Error(`Sicherung hat Version ${j.version}, diese App kennt nur Version 1.`);
  for (const s of STORES) if (!Array.isArray(j.stores[s]) || j.stores[s].some(o => !o || typeof o.id !== "string")) throw new Error(`Sicherung ist unvollständig (Bereich „${s}“).`);
  return j;
}
/** Ersetzt den gesamten Bestand in einer Transaktion: entweder alles oder nichts. */
export const wiederherstellen = j => tx(STORES, "readwrite", t => { for (const s of STORES) { t.objectStore(s).clear(); for (const o of j.stores[s]) t.objectStore(s).put(o); } });
export const neueId = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
