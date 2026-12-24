// Große Bibliotheken erst bei Bedarf laden (liegen alle lokal in /vendor und im Offline-Speicher).
const skripte = {};
const skript = u => skripte[u] ??= new Promise((ok, nein) => { const s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = () => { delete skripte[u]; nein(new Error("Programmteil konnte nicht geladen werden: " + u)); }; document.head.append(s); });
export const excelJS = async () => { await skript("vendor/exceljs.min.js"); return window.ExcelJS; };
export const pdfMake = async () => { await skript("vendor/pdfmake.min.js"); await skript("vendor/vfs_fonts.js"); return window.pdfMake; };
export const docxLib = () => import("../vendor/docx.js");
export const anthropic = async () => (await import("../vendor/anthropic.js")).default;
let pj;
export const pdfJS = async () => { if (!pj) { pj = await import("../vendor/pdf.min.mjs"); pj.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdf.worker.min.mjs", import.meta.url).href; } return pj; };
export async function pdfOeffnen(daten) {
  const p = await pdfJS(); const b = n => new URL("../vendor/pdfjs/" + n, import.meta.url).href;
  return p.getDocument({ data: new Uint8Array(daten.slice(0)), wasmUrl: b(""), standardFontDataUrl: b("fonts/"), isEvalSupported: false }).promise;
}
export function herunterladen(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export const dateiname = s => s.replace(/[^\wäöüÄÖÜß.-]+/g, "_");
