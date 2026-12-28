import * as db from "./db.js";
import { Dez, parseZahl, parseDatum, datumDe } from "./dezimal.js";
import { MODI, VERKEHR, ARTEN, MENGENARTEN, RICHTUNGEN, EINHEITEN, PUNKTE_MENGE, KLASSEN, KLASSENLISTE, NICHT_NACHSCHLAGBAR } from "./regeln.js";
import { normUN, normVG, bestaetige, geschaeftsjahr, pruefe, jahreslisten } from "./pruefung.js";
import { auswerten, mehrjahre, punkte } from "./auswertung.js";
import * as tab from "./tabelle.js";
import * as ki from "./ki.js";
import { alleDiagramme, alsPng } from "./diagramme.js";
import * as ber from "./bericht.js";
import * as bau from "./bausteine.js";
import { herunterladen, dateiname, pdfOeffnen } from "./laden.js";

export const APP_VERSION = "1.8.0";
const $ = s => document.querySelector(s), esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const S = { kunden: [], berichte: [], positionen: [], belege: [], stofflisten: [], profile: [], wissen: [], bausteine: [], einst: { id: "app" }, kundeId: "", jahr: new Date().getFullYear() - 1, filter: "offen", suche: "", menge: 150, wahl: new Set(), entwurf: null, vorgabe: { richtung: "", verkehr: [], mengenart: "", einheit: "" } };
const kunde = () => S.kunden.find(k => k.id === S.kundeId);
const zahlDe = s => s ? Dez.von(s).toString().replace(".", ",") : "";
const opt = (o, w, leer) => (leer !== undefined ? `<option value="">${esc(leer)}</option>` : "") + Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === String(w ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("");
const F = (name, label, wert, o = {}) => `<label class="f${o.k ? " " + o.k : ""}">${esc(label)}<input name="${name}" value="${esc(wert)}" type="${o.t || "text"}" ${o.x || ""}>${o.nach || ""}</label>`;
const Sel = (name, label, o, wert, leer, x = "") => `<label class="f">${esc(label)}<select name="${name}" ${x}>${opt(o, wert, leer)}</select></label>`;

export function melde(t, fehler) { const d = document.createElement("div"); d.textContent = t; if (fehler) d.className = "f"; $("#meldung").replaceChildren(...[...$("#meldung").children].filter(x => x.className === "f"), d); setTimeout(() => d.remove(), fehler ? 9000 : 4000); }
const fehler = e => { console.error(e); melde(e?.name === "QuotaExceededError" ? "Der Speicherplatz des Geräts reicht nicht aus. Es wurde nichts gespeichert." : e?.message || String(e), true); };
function dialog(html, knoepfe = [["ok", "OK", "p"]]) {
  const d = $("#dialog"); d.innerHTML = `<form method="dialog">${html}<div class="reihe mitte" style="margin:16px 0 0;justify-content:flex-end">${knoepfe.map(([w, t, k]) => `<button value="${w}" class="${k || ""}"${w === "" ? " formnovalidate" : ""}>${esc(t)}</button>`).join("")}</div></form>`;
  return new Promise(ok => { d.returnValue = ""; d.onclose = () => ok({ wert: d.returnValue, daten: Object.fromEntries(new FormData(d.querySelector("form"))) }); d.showModal(); });
}
const frage = async (t, ja = "Ja", gef) => (await dialog(`<p>${esc(t)}</p>`, [["", "Abbrechen"], ["ja", ja, gef ? "gef" : "p"]])).wert === "ja";

/** Wert mit Kennzeichnung, wenn er aus der Stoffliste ergänzt wurde */
const mitErg = (p, e, f) => e.ergaenzt[f] ? `<span class="erg" title="${esc("ergänzt aus " + e.ergaenzt[f].quelle)}">${esc(e.ergaenzt[f].wert)}<small>ergänzt</small></span>` : esc(p[f]);
const hatErg = x => Object.keys(x.e.ergaenzt).length > 0;
let cache = null;
const aw = () => cache ??= auswerten({ kunde: kunde(), jahr: S.jahr, positionen: S.positionen, listen: S.stofflisten });
const neu = () => { cache = null; };
const jahre = () => mehrjahre({ kunde: kunde(), positionen: S.positionen, listen: S.stofflisten, bis: S.jahr });
const bmap = () => new Map(S.belege.map(b => [b.id, b]));
async function ladeAlles() {
  [S.kunden, S.berichte, S.positionen, S.belege, S.stofflisten, S.profile, S.wissen] = await Promise.all(["kunden", "berichte", "positionen", "belege", "stofflisten", "profile", "wissen"].map(db.alle));
  S.bausteine = (await db.hole("einstellungen", "bausteine"))?.liste || [];
  S.einst = await db.hole("einstellungen", "app") || { id: "app" };
  S.kunden.sort((a, b) => a.name.localeCompare(b.name, "de")); neu();
  if (!kunde()) S.kundeId = S.einst.letzterKunde && S.kunden.some(k => k.id === S.einst.letzterKunde) ? S.einst.letzterKunde : S.kunden[0]?.id || "";
  if (S.einst.letztesJahr) S.jahr = S.einst.letztesJahr;
}
async function speichern(store, ...o) { await db.speichere(store, ...o); neu(); }
const merkeWahl = () => { S.einst = { ...S.einst, letzterKunde: S.kundeId, letztesJahr: S.jahr }; return db.speichere("einstellungen", S.einst); };

// ───────── Navigation
const NAV = [["start", "1. Kunde und Jahr"], ["import", "2. Belege"], ["pruefen", "3. Prüfen"], ["auswerten", "4. Auswerten"], ["bericht", "5. Bericht"], ["listen", "Stofflisten"], ["bausteine", "Textbausteine"], ["wissen", "Wissensdatenbank"], ["einstellungen", "Einstellungen"]];
const seite = () => { const [a, b] = location.hash.slice(1).split("/"); return [NAV.some(n => n[0] === a) ? a : "start", b]; };
function geruest() {
  const [s] = seite(), k = kunde(), n = k ? aw().offen.length : 0;
  $("#kopf").innerHTML = `<strong>Gefahrgut-Jahresbericht GbV</strong><span class="wahl">${k ? `${esc(k.name)} · Geschäftsjahr ${geschaeftsjahr(k, S.jahr).name}` : "Noch kein Kunde gewählt"}</span>`;
  $("#nav").innerHTML = NAV.map(([a, t]) => `<a href="#${a}" class="${a === s ? "an" : ""}${a === "listen" ? " trenn" : ""}"${a === s ? ' aria-current="page"' : ""}>${t}${a === "pruefen" && n ? ` <span class="z" title="offene Positionen">${n}</span>` : ""}</a>`).join("");
}
let lauf = 0;
async function zeige(nachOben) {
  const nr = ++lauf, [s, id] = seite(); geruest(); const m = $("#inhalt"); m.className = s === "pruefen" ? "breit" : "";
  if (["import", "pruefen", "auswerten", "bericht"].includes(s) && !kunde()) { m.innerHTML = `<h1>Kein Kunde gewählt</h1><p>Legen Sie zuerst einen Kunden an.</p><a class="knopf p" href="#start">Zu Schritt 1</a>`; return; }
  const h = await ({ start, import: importS, pruefen: id ? () => position(id) : pruefen, auswerten: auswertenS, bericht: berichtS, listen: listenS, bausteine: bausteineS, wissen: wissenS, einstellungen: einstellungenS })[s]();
  if (nr !== lauf) return; m.innerHTML = h; if (nachOben) { scrollTo(0, 0); $("#nav .an")?.scrollIntoView({ block: "nearest", inline: "center" }); }
  if (s === "pruefen" && id) original(S.positionen.find(p => p.id === id)).catch(fehler);
}
addEventListener("hashchange", () => zeige(true).catch(fehler));
const offenHinweis = a => `<div class="${a.offen.length ? "hin" : "karte gut"}">${esc(ber.offenSatz(a))}${a.offen.length ? ` <a href="#pruefen">Positionen prüfen</a>` : ""}</div>`;

// ───────── 1. Kunde und Jahr
function start() {
  const k = kunde(), sicher = S.einst.letzteSicherung;
  const liste = S.kunden.map(x => `<option value="${x.id}"${x.id === S.kundeId ? " selected" : ""}>${esc(x.name)}</option>`).join("");
  const bisJahr = new Date().getFullYear() + 1; let h = `<h1>Kunde und Geschäftsjahr</h1>`;
  if (S.kunden.length) {
    const gj = geschaeftsjahr(k, S.jahr), a = aw();
    h += `<div class="karte"><div class="reihe"><label class="f">Kunde<select data-c="kunde">${liste}</select></label><label class="f">Geschäftsjahr<select data-c="jahr">${Array.from({ length: 12 }, (_, i) => bisJahr - i).map(j => `<option value="${j}"${j === S.jahr ? " selected" : ""}>${geschaeftsjahr(k, j).name}</option>`).join("")}</select></label></div>
    <p>Zeitraum: ${datumDe(gj.von)} bis ${datumDe(gj.bis)}<br><strong>Frist für den Jahresbericht: ${datumDe(a.frist)}</strong> <span class="leise">(ein halbes Jahr nach Ablauf des Geschäftsjahres, § 8 Abs. 5 GbV)</span>${fristText(a.frist)}</p>
    <p>${a.alle.length} Positionen, davon ${a.ok.length} geprüft und ${a.offen.length ? `<mark>${a.offen.length} offen</mark>` : "0 offen"}.</p>
    <div class="reihe mitte"><a class="knopf p" href="#import">Weiter zu den Belegen</a><button data-a="kundeEdit" data-id="${k.id}">Kundendaten bearbeiten</button><button data-a="kundeNeu">Neuer Kunde</button><button class="gef" data-a="kundeWeg" data-id="${k.id}">Kunde löschen</button></div></div>`;
  } else h += `<div class="karte"><p>Legen Sie Ihren ersten Kunden an oder spielen Sie eine Sicherung ein.</p><div class="reihe mitte"><button class="p" data-a="kundeNeu">Neuer Kunde</button><a class="knopf" href="#einstellungen">Sicherung einspielen</a></div></div>`;
  if (!S.stofflisten.length) h += `<div class="hin">Es ist noch keine Stoffliste hinterlegt. Ohne Liste gilt für jede Position: „${NICHT_NACHSCHLAGBAR}“. <a href="#listen">Stoffliste importieren</a></div>`;
  h += `<div class="karte"><h2>Sicherung</h2><p>${sicher ? `Letzte Sicherung: ${new Date(sicher).toLocaleString("de-DE")}` : "<mark>Es wurde noch keine Sicherung erstellt.</mark>"}</p><p class="leise klein">Alle Daten liegen nur auf diesem Gerät. Safari kann Daten löschen, wenn eine Website länger nicht benutzt wird. Legen Sie die App deshalb auf den Home-Bildschirm bzw. ins Dock und sichern Sie regelmäßig, zum Beispiel in iCloud Drive.</p><button data-a="sichern">Sicherung erstellen</button></div>`;
  return h;
}
function fristText(f) { const t = Math.round((Date.parse(f) - Date.parse(new Date().toISOString().slice(0, 10))) / 864e5); return t < 0 ? ` <mark>Frist seit ${-t} Tagen abgelaufen</mark>` : t < 60 ? ` <mark>noch ${t} Tage</mark>` : ""; }
const MONATE = Object.fromEntries(["Januar (Kalenderjahr)", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"].map((m, i) => [i + 1, m]));
async function kundeDialog(k) {
  const r = await dialog(`<h2>${k.id ? "Kundendaten" : "Neuer Kunde"}</h2><div class="raster">${F("name", "Name des Unternehmens", k.name || "", { k: "w2", x: "required" })}${F("strasse", "Straße und Hausnummer", k.strasse || "")}${F("ort", "PLZ und Ort", k.ort || "")}${Sel("gjBeginnMonat", "Geschäftsjahr beginnt im", MONATE, k.gjBeginnMonat || 1)}${Sel("profilId", "Briefkopf und Beauftragter", Object.fromEntries(S.profile.map(p => [p.id, p.name])), k.profilId, "noch nicht gewählt")}</div>
    <label class="f" style="margin-top:12px">Weitere Schreibweisen in Belegen (eine je Zeile)<textarea name="alias" style="min-height:70px">${esc(k.alias || "")}</textarea></label><p class="klein leise">Daran erkennt die App bei KI-Belegen, ob der Kunde Absender oder Empfänger ist.</p>
    <label class="f">Frühere Jahresmengen für den Mehrjahresvergleich<textarea name="historie" style="min-height:80px" placeholder="2023;gesamt;12,5&#10;2023;3;8,2">${esc((k.historie || []).map(h => `${h.jahr};${h.klasse};${zahlDe(h.t)}`).join("\n"))}</textarea></label><p class="klein leise">Je Zeile: Jahr;gesamt oder Klasse;Tonnen. Diese Werte erscheinen als „Nutzereingabe“. Jahre mit Positionen in der App rechnet die App selbst.</p>`, [["", "Abbrechen"], ["ok", "Speichern", "p"]]);
  if (r.wert !== "ok") return; const d = r.daten, historie = [], schlecht = [];
  for (const z of d.historie.split("\n").map(x => x.trim()).filter(Boolean)) { const [j, kl, t] = z.split(";").map(x => x.trim()), w = parseZahl(t); if (/^\d{4}$/.test(j) && (kl?.toLowerCase() === "gesamt" || KLASSENLISTE.includes(kl)) && w.wert !== null && !w.wert.startsWith("-")) historie.push({ jahr: +j, klasse: kl.toLowerCase() === "gesamt" ? "gesamt" : kl, t: w.wert }); else schlecht.push(z); }
  const n = { ...k, id: k.id || db.neueId(), name: d.name.trim(), strasse: d.strasse.trim(), ort: d.ort.trim(), gjBeginnMonat: +d.gjBeginnMonat, profilId: d.profilId, alias: d.alias, historie };
  await speichern("kunden", n); S.kunden = [...S.kunden.filter(x => x.id !== n.id), n].sort((a, b) => a.name.localeCompare(b.name, "de")); S.kundeId = n.id; await merkeWahl(); await zeige();
  if (schlecht.length) melde("Nicht übernommen (Format unklar): " + schlecht.join(" | "), true);
}

// ───────── 2. Import
const EINH = Object.fromEntries(Object.keys(EINHEITEN).map(k => [k, k]));
const vorgabeFelder = v => `<div class="reihe">${Sel("richtung", "Richtung", RICHTUNGEN, v.richtung, "keine Vorgabe", 'data-v')}${Sel("mengenart", "Mengenart", MENGENARTEN, v.mengenart, "keine Vorgabe", 'data-v')}${Sel("einheit", "Einheit", EINH, v.einheit, "keine Vorgabe", 'data-v')}</div><div>Verkehrsträger: ${MODI.map(m => `<label class="wahlk"><input type="checkbox" data-v name="verkehr" value="${m}"${v.verkehr.includes(m) ? " checked" : ""}>${VERKEHR[m].name}</label>`).join("")}</div>`;
async function importS() {
  if (S.entwurf) return entwurfS();
  const eigene = S.belege.filter(b => b.kundeId === S.kundeId && b.jahr === S.jahr).sort((a, b) => b.zeit.localeCompare(a.zeit)), n = id => S.positionen.filter(p => p.quelle?.belegId === id).length;
  return `<h1>Belege importieren</h1><div class="karte"><h2>Vorgaben für fehlende Angaben</h2><p class="klein leise">Nur ausfüllen, wenn es für alle Belege dieses Imports zutrifft. Die App verwendet eine Vorgabe nur dort, wo der Beleg nichts angibt.</p>${vorgabeFelder(S.vorgabe)}</div>
  <div class="karte"><h2>Dateien auswählen</h2><div class="reihe mitte"><label class="knopf p">Excel oder CSV<input type="file" data-c="tabelle" accept=".xlsx,.xlsm,.csv,.txt" hidden></label><label class="knopf p">PDF<input type="file" data-c="pdfDateien" accept="application/pdf,.pdf" multiple hidden></label><label class="knopf">Fotos (KI)<input type="file" data-c="kiDateien" accept="image/*" multiple hidden></label><button data-a="posNeu">Position von Hand</button></div>
  <p class="klein leise">Excel, CSV und PDF mit Text werden auf dem Gerät gelesen, auch offline. Nur eingescannte PDF und Fotos brauchen die KI: Sie werden erst nach Ihrem Tippen an Anthropic übertragen, dafür brauchen Sie einen <a href="#einstellungen">API-Schlüssel</a> und Internet.</p><div id="fortschritt"></div></div>
  <div class="karte"><h2>Importierte Belege</h2>${eigene.length ? `<ul class="liste">${eigene.map(b => `<li><span>${esc(b.name)}<br><small class="leise">${new Date(b.zeit).toLocaleString("de-DE")} · ${n(b.id)} Positionen${b.info ? " · " + esc(b.info) : ""}</small></span><button data-a="belegWeg" data-id="${b.id}" class="gef">Löschen</button></li>`).join("")}</ul>` : "<p>Für dieses Geschäftsjahr sind noch keine Belege importiert.</p>"}</div>`;
}
const pruefsumme = async buf => [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map(x => x.toString(16).padStart(2, "0")).join("");
async function schonDa(hash, name) { const b = S.belege.find(x => x.hash === hash && x.kundeId === S.kundeId); return !b || await frage(`„${name}“ wurde bereits importiert (${b.name}, Geschäftsjahr ${b.jahr}). Trotzdem noch einmal importieren?`, "Erneut importieren"); }
let lfdN = null; const naechste = () => { const m = Math.max(0, ...S.positionen.filter(p => p.kundeId === S.kundeId && p.jahr === S.jahr).map(p => p.lfd)); return lfdN = Math.max(lfdN ?? 0, m) + 1; };
async function uebernehme(beleg, datei, posn) {
  lfdN = null; const fertig = posn.map(p => ({ ...p, id: db.neueId(), kundeId: beleg.kundeId, jahr: beleg.jahr, lfd: naechste(), quelle: { ...p.quelle, belegId: beleg.id, datei: beleg.name } }));
  await db.gemeinsam([{ store: "belege", put: [beleg] }, { store: "dateien", put: [datei] }, { store: "positionen", put: fertig }]);
  S.belege.push(beleg); S.positionen.push(...fertig); neu(); return fertig;
}
async function tabelleGewaehlt(file) {
  const buf = await file.arrayBuffer(), hash = await pruefsumme(buf); if (!await schonDa(hash, file.name)) return;
  const blaetter = await tab.leseTabelle(buf, file.name); if (!blaetter.length) throw new Error("Die Datei enthält keine Daten.");
  S.entwurf = { art: "belege", name: file.name, typ: file.type, buf, hash, blaetter, blatt: 0, format: "de" }; setzeKopf(S.entwurf, tab.FELDER); await zeige(true);
}
const istPdf = f => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
/** PDF auf dem Gerät lesen: eine Datei mit Vorschau, mehrere direkt. Nicht lesbare Dateien werden für die KI angeboten, nie von selbst gesendet. */
async function pdfGewaehlt(files) {
  const { lesePdf } = await import("./pdf.js"), zeigeF = t => { const f = $("#fortschritt"); if (f) f.innerHTML = t; }, ziel = [S.kundeId, S.jahr], probleme = [], ki = []; let summe = 0;
  for (const [i, file] of files.entries()) try {
    if (!istPdf(file)) throw new Error("keine PDF-Datei");
    const pre = `<strong>${i + 1} von ${files.length}:</strong> ${esc(file.name)} – `; zeigeF(`<p>${pre}wird gelesen …</p>`);
    const buf = await file.arrayBuffer(), hash = await pruefsumme(buf); if (!await schonDa(hash, file.name)) continue;
    const r = await lesePdf(buf, t => zeigeF(`<p>${pre}${esc(t)}</p>`));
    if (S.kundeId !== ziel[0] || S.jahr !== ziel[1]) throw new Error("Kunde oder Jahr wurde gewechselt. Bitte erneut importieren.");
    if (!r.lesbar) { ki.push(file); probleme.push(`${file.name}: ${r.nurScan ? "eingescannt, enthält keinen lesbaren Text" : "keine Gefahrgutposition eindeutig erkannt"}.`); continue; }
    const e = { art: "belege", pdf: true, name: file.name, file, buf, hash, blaetter: [r.blatt], blatt: 0, format: r.format, warnungen: r.warnungen, weg: r.weg }; setzeKopf(e, tab.FELDER, 0);
    if (files.length === 1) { S.entwurf = e; await zeige(true); return; }
    summe += await entwurfSpeichern(e); probleme.push(...r.warnungen.map(w => `${file.name}, ${w}`)); if (r.weg.length) probleme.push(`${file.name}: ${r.weg.length} Zeilen ohne UN-Nummer übersprungen (${r.weg.slice(0, 2).join("; ").slice(0, 160)}).`);
  } catch (e) { console.error(e); probleme.push(`${file.name}: ${e.message}`); }
  S.kiDateien = ki; await zeige(); const offen = aw().offen.length;
  zeigeF(`${summe ? `<p class="gut">${summe} Positionen übernommen und automatisch geprüft, insgesamt offen: ${offen}. <a href="#pruefen">Zu den Positionen</a></p>` : ""}${probleme.length ? `<div class="hin">${probleme.map(esc).join("<br>")}${ki.length ? `<div class="reihe" style="margin:10px 0 0"><button class="p" data-a="kiRest">${ki.length === 1 ? "Diese Datei" : `Diese ${ki.length} Dateien`} mit KI auslesen</button></div>` : ""}</div>` : ""}`);
}
function setzeKopf(e, felder, kopf) { const z = e.blaetter[e.blatt].zeilen; e.kopf = kopf ?? tab.rateKopfzeile(z, felder); e.zuordnung = tab.rateZuordnung(z[e.kopf].werte, felder); }
async function entwurfSpeichern(e) {
  const id = db.neueId(), p = entwurfPositionen(e), typ = e.pdf ? "application/pdf" : "tabelle", k = e.blaetter[e.blatt].zeilen[e.kopf];
  await uebernehme({ id, kundeId: S.kundeId, jahr: S.jahr, name: e.name, typ, hash: e.hash, zeit: new Date().toISOString(), ...(e.pdf ? { info: ["auf dem Gerät gelesen", ...e.warnungen].join(" · ") } : { kopfZeile: k.nr }) }, { id, typ, daten: e.buf }, p); return p.length;
}
const entwurfZeilen = e => e.blaetter[e.blatt].zeilen.slice(e.kopf + 1);
/** Angaben aus dem Kopf der PDF-Seite, soweit die Zeile selbst nichts nennt */
function pdfErgaenzen(p, z) {
  const k = z.kopf, H = p.hinweise, frei = f => p.herkunft[f] !== "Beleg" && !H.some(h => h.code === "unlesbar:" + f), aus = `Beleg (Kopf Seite ${z.seite})`;
  Object.assign(p.quelle, { seite: z.seite, zitat: z.text, absender: k.absender, empfaenger: k.empfaenger, einzelbeleg: z.einzelbeleg });
  if (frei("datum")) { if (k.datum) { p.datum = k.datum; p.herkunft.datum = aus; p.quelle.datumsart = k.datumsart; } else if (k.datumMehrfach) H.push({ code: "unlesbar:datum", text: "Mehrere verschiedene Datumsangaben auf der Seite – Beförderungsdatum bitte wählen" }); }
  if (frei("belegnr") && k.belegnr) { p.belegnr = k.belegnr; p.herkunft.belegnr = aus; }
  if (frei("richtung")) { const r = ki.richtungAus(kunde(), k.absender, k.empfaenger); if (r) { p.richtung = r; p.herkunft.richtung = `Beleg (Name des Kunden bei ${r === "versendet" ? "Absender" : "Empfänger"})`; } }
  if (p.herkunft.art !== "Beleg" && k.art) H.push({ code: "art_seite", text: `Die Seite nennt „${k.art}“ – Beförderungsart bitte prüfen` });
  if (z.scan) H.push({ code: "scan", text: "Text stammt aus der Texterkennung eines Scans – bitte mit dem Beleg vergleichen" });
  H.push(...z.hinweise);
}
function entwurfPositionen(e) {
  const mk = e.zuordnung.menge === undefined ? "" : e.blaetter[e.blatt].zeilen[e.kopf].werte[e.zuordnung.menge], kopfE = tab.einheitAusKopf(mk), kopfM = tab.mengenartAusKopf(mk);
  return entwurfZeilen(e).map(z => { const r = {}; for (const [f, i] of Object.entries(e.zuordnung)) r[f] = z.werte[i];
    const p = tab.ausRohwerten(r, S.vorgabe, e.format); for (const [f, w] of [["einheit", kopfE], ["mengenart", kopfM]]) if (w && (!p[f] || p.herkunft[f] !== "Beleg") && !p.hinweise.some(h => h.code === "unlesbar:" + f)) { p[f] = w; p.herkunft[f] = "Beleg"; if (f === "einheit") p.einheitRoh = ""; }
    p.quelle = { zeile: z.nr, blatt: e.pdf || e.blaetter[e.blatt].name === "CSV" ? "" : e.blaetter[e.blatt].name }; if (e.pdf) pdfErgaenzen(p, z); return p; }).filter(p => p.un || p.menge || p.hinweise.some(h => /:(un|menge)$/.test(h.code)));
}
function zuordnungS(e, felder) {
  const b = e.blaetter[e.blatt], kopf = b.zeilen[e.kopf].werte, sp = Object.fromEntries(kopf.map((k, i) => [i, `${i + 1}: ${tab.anzeige(k).replace(/\s+/g, " ").slice(0, 40) || "(ohne Titel)"}`]));
  return `${e.pdf ? `<p class="klein leise">Aus dem PDF gelesene Spalten. Bitte nur ändern, wenn etwas falsch zugeordnet ist.</p>` : ""}<div class="reihe"${e.pdf ? " hidden" : ""}>${Sel("blatt", "Tabellenblatt", Object.fromEntries(e.blaetter.map((x, i) => [i, x.name])), e.blatt, undefined, "data-e")}${Sel("kopf", "Überschriften stehen in Zeile", Object.fromEntries(b.zeilen.slice(0, 20).map((z, i) => [i, `Zeile ${z.nr}: ${z.werte.map(tab.anzeige).filter(Boolean).slice(0, 4).join(" | ").slice(0, 50)}`])), e.kopf, undefined, "data-e")}</div>
  <div class="raster">${Object.entries(felder).map(([f, [t]]) => Sel("z:" + f, t, sp, e.zuordnung[f], "– nicht vorhanden –", "data-e")).join("")}</div>`;
}
const FEHLT = { richtung: "versendet/empfangen", einheit: "Einheit", mengenart: "netto/brutto", verkehr: "Verkehrsträger" };
const leerFeld = (p, f) => !p[f]?.length && !(f === "einheit" && p.einheitRoh) && !(p.hinweise || []).some(h => h.code === "unlesbar:" + f);
const fehltHinweis = p => { const f = Object.keys(FEHLT).map(f => [f, p.filter(x => leerFeld(x, f)).length]).filter(x => x[1]); return f.length ? `<div class="hin"><strong>Das steht nicht in der Datei:</strong> ${f.map(([k, n]) => `${FEHLT[k]} (${n} Zeilen)`).join(", ")}. Bitte oben unter „Vorgaben“ einmal für die ganze Datei festlegen, dann läuft die Prüfung automatisch durch.</div>` : ""; };
function entwurfS() {
  const e = S.entwurf, p = entwurfPositionen(e), gj = geschaeftsjahr(kunde(), S.jahr), jl = jahreslisten(p), g = p.map(p => ({ p, e: pruefe(p, { listen: S.stofflisten, gj, jahresliste: jl }) })), nOk = g.filter(x => x.e.status === "geprueft").length, nErg = f => g.filter(x => x.e.ergaenzt[f]).length, nG = c => g.filter(x => x.e.gruende.some(y => y.code.startsWith(c))).length, un = e.zuordnung.un !== undefined;
  return `<h1>Spalten zuordnen: ${esc(e.name)}</h1><div class="karte">${zuordnungS(e, tab.FELDER)}<div class="reihe" style="margin-top:12px">${Sel("format", "Zahlen im Text sind geschrieben als", { ...(e.pdf ? { auto: "nicht eindeutig – mehrdeutige Zahlen bleiben offen" } : {}), de: "Deutsch: 1.234,567", en: "Englisch: 1,234.567" }, e.format, undefined, "data-e")}</div></div>
  <div class="karte"><h2>Vorgaben für fehlende Angaben</h2>${vorgabeFelder(S.vorgabe)}</div>
  <div class="karte"><h2>Vorschau</h2><p>${p.length} Positionen erkannt, ${entwurfZeilen(e).length - p.length} Zeilen ohne UN-Nummer und Menge werden übersprungen.</p>${e.warnungen?.length ? `<div class="hin">${e.warnungen.map(esc).join("<br>")}</div>` : ""}${e.weg?.length ? `<details><summary>${e.weg.length} Zeilen mit Zahlen, aber ohne UN-Nummer übersprungen</summary><p class="klein">${e.weg.slice(0, 100).map(esc).join("<br>")}</p></details>` : ""}
  <p><strong>${nOk} von ${p.length} Positionen sind vollständig und automatisch geprüft.</strong>${p.length && jl(p[0]) ? ` Die Datei enthält kein Datum. Sie wird als Jahresliste dem Geschäftsjahr ${gj.name} zugeordnet.` : ""}</p>${fehltHinweis(p)}
  <p id="abgleich"><strong>Abgleich mit der Stoffliste:</strong> ergänzt werden ${nErg("klasse")} × Klasse, ${nErg("vg")} × Verpackungsgruppe, ${nErg("benennung")} × Benennung. ${[["mehrere", "mit Einträgen verschiedener Klassen oder Sonderhinweisen (Auswahl nötig)"], ["klasse_abweichend", "mit abweichender Klasse"], ["vg_abweichend", "mit abweichender Verpackungsgruppe"], ["un_unbekannt", "mit unbekannter UN-Nummer"], ["keine_liste", "ohne passende Stoffliste"]].map(([c, t]) => [nG(c), t]).filter(x => x[0]).map(([n, t]) => `<mark>${n} ${t}</mark>`).join(" ")}</p><div class="scroll"><table class="daten klein"><thead><tr><th>Zeile</th><th>Datum</th><th>Beleg</th><th>Richtung</th><th>Verkehr</th><th>UN / Benennung</th><th>Klasse</th><th>VG</th><th class="r">Menge</th><th>Art</th><th>Hinweise</th></tr></thead><tbody>${g.slice(0, 20).map(({ p: x, e }) => `<tr><td>${x.quelle.seite ? `S. ${x.quelle.seite}, ` : ""}${x.quelle.zeile}</td><td>${datumDe(x.datum)}</td><td>${esc(x.belegnr)}</td><td>${x.richtung}</td><td>${x.verkehr.join(", ")}</td><td>${x.un}<br><small>${mitErg(x, e, "benennung")}</small></td><td>${mitErg(x, e, "klasse")}</td><td>${mitErg(x, e, "vg")}</td><td class="r">${x.menge ? Dez.von(x.menge).deVoll() : ""} ${esc(x.einheit || x.einheitRoh)}</td><td>${ARTEN[x.art]}</td><td>${e.gruende.map(h => `<mark>${esc(h.text)}</mark>`).join(" ")}</td></tr>`).join("")}</tbody></table></div>
  ${un ? "" : `<div class="hin">Bitte die Spalte mit der UN-Nummer zuordnen.</div>`}<div class="reihe mitte"><button class="p" data-a="entwurfOk"${un && p.length ? "" : " disabled"}>${p.length} Positionen übernehmen</button><button data-a="entwurfAb">Abbrechen</button>${e.pdf ? `<button data-a="kiStatt">Stattdessen mit KI auslesen</button>` : ""}</div></div>`;
}
async function kiStart(files) {
  const g = await db.hole("geheim", "api"); if (!g?.schluessel) { melde("Bitte zuerst den API-Schlüssel in den Einstellungen hinterlegen.", true); location.hash = "einstellungen"; return; }
  if (!navigator.onLine) throw new Error("Keine Internetverbindung. Die KI-Auslesung geht nur online.");
  if (!g.hinweisBestaetigt) {
    const r = await dialog(`<h2>Belegdaten gehen an Anthropic</h2><p>Zum Auslesen überträgt die App die gewählten PDF-Dateien und Fotos <strong>vollständig</strong> an die Anthropic-API. Darin können Namen, Anschriften und andere personenbezogene oder vertrauliche Daten stehen.</p><p>Das voreingestellte Modell Claude Opus 5.6 setzt beim Anbieter eine Speicherung der Anfragen von bis zu 30 Tagen voraus. Klären Sie bitte vorab, ob Sie die Belege Ihrer Kunden dafür übermitteln dürfen (z. B. Vertrag zur Auftragsverarbeitung), oder schwärzen Sie die Belege.</p><p>Die Kosten rechnet Anthropic über Ihren eigenen Schlüssel ab.</p>`, [["", "Nicht übertragen"], ["ja", "Verstanden, übertragen", "p"]]);
    if (r.wert !== "ja") return; g.hinweisBestaetigt = new Date().toISOString(); await db.speichere("geheim", g);
  }
  const ziel = { kundeId: S.kundeId, jahr: S.jahr }, k = kunde(), vorgabe = structuredClone(S.vorgabe), zeigeF = t => { const f = $("#fortschritt"); if (f) f.innerHTML = t; }; let summe = 0; const probleme = [];
  for (const [i, file] of [...files].entries()) try {
    const pre = `<p><strong>${i + 1} von ${files.length}:</strong> ${esc(file.name)} – `; zeigeF(pre + "wird vorbereitet …</p>");
    const roh = await file.arrayBuffer(), hash = await pruefsumme(roh); if (!await schonDa(hash, file.name)) continue;
    const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name), daten = pdf ? roh : await ki.bildAlsJpeg(roh, file.type), typ = pdf ? "application/pdf" : "image/jpeg";
    let texte = []; if (pdf) texte = await ki.pdfTexte(roh).catch(() => { throw new Error("PDF ist beschädigt oder passwortgeschützt."); });
    zeigeF(pre + "wird ausgelesen. Das kann einige Minuten dauern …</p>");
    const j = await ki.auslesen({ daten, typ, schluessel: g.schluessel, modell: S.einst.modell || "claude-opus-5-6", melden: t => zeigeF(pre + esc(t) + "</p>") });
    if (kunde()?.id !== ziel.kundeId || S.jahr !== ziel.jahr) { S.kundeId = ziel.kundeId; S.jahr = ziel.jahr; neu(); }
    const id = db.neueId(), posn = ki.positionenAus(j, { kunde: k, vorgabe, seitentexte: texte });
    await uebernehme({ id, ...ziel, name: file.name, typ, hash, zeit: new Date().toISOString(), info: ["ausgelesen mit " + j.modell, j.bemerkung].filter(Boolean).join(" · ") }, { id, typ, daten }, posn);
    summe += posn.length; if (!posn.length) probleme.push(`${file.name}: keine Gefahrgutposition gefunden – bitte Beleg ansehen.`);
  } catch (e) { console.error(e); probleme.push(`${file.name}: ${e.message}`); }
  await zeige(); zeigeF(`${summe ? `<p class="gut">${summe} Positionen übernommen. Sie bleiben offen, bis Sie sie mit dem Beleg verglichen haben. <a href="#pruefen">Jetzt prüfen</a></p>` : ""}${probleme.length ? `<div class="hin">${probleme.map(esc).join("<br>")}</div>` : ""}`);
}

// ───────── 3. Prüfen
function sichtbar() {
  const a = aw(), q = S.suche.trim().toLowerCase();
  return a.alle.filter(x => (S.filter === "alle" || (S.filter === "ergaenzt" ? hatErg(x) : S.filter === "doppelt" ? a.duplikate.has(x.p.id) : x.e.status === S.filter)) && (!q || [x.p.un, x.e.benennung, x.p.belegnr, x.p.lfd, x.p.quelle?.datei, x.p.quelle?.absender, x.p.quelle?.empfaenger, ...x.e.gruende.map(g => g.text)].join(" ").toLowerCase().includes(q)));
}
/** Je Beleg: Angaben, die überall fehlen, einmal für alle Positionen festlegen */
async function fehlendesJeBeleg() {
  const g = new Map(); for (const { p, e } of aw().offen) { const f = Object.keys(FEHLT).filter(f => leerFeld(p, f)); if (f.length) { const k = p.quelle?.belegId || ""; const x = g.get(k) || { n: 0, felder: {} }; x.n++; f.forEach(y => { x.felder[y] = (x.felder[y] || 0) + 1; }); g.set(k, x); } }
  const o = { richtung: RICHTUNGEN, einheit: EINH, mengenart: MENGENARTEN, verkehr: { ...Object.fromEntries(MODI.map(m => [m, VERKEHR[m].name])), "ADR,IMDG": "Straße und See", "ADR,IATA": "Straße und Luft" } }; let h = "";
  for (const [id, x] of [...g].filter(([, x]) => x.n > 1).slice(0, 5)) {
    const b = S.belege.find(y => y.id === id); let kopf = "";
    if (b?.typ === "tabelle" && b.kopfZeile !== undefined) try { const d = await db.hole("dateien", id), q = S.positionen.find(p => p.quelle?.belegId === id).quelle, bl = (await tab.leseTabelle(d.daten, b.name)).find(y => !q.blatt || y.name === q.blatt); kopf = bl.zeilen.find(z => z.nr === b.kopfZeile).werte.map(tab.anzeige).filter(Boolean).join(" | "); } catch (e) { console.warn(e); }
    h += `<div class="karte fuell" data-beleg="${esc(id)}"><h2>${esc(b?.name || "Von Hand erfasst")}: fehlende Angaben einmal für alle festlegen</h2><p class="klein leise">Diese Angaben stehen nicht im Beleg, die App darf sie nicht raten. Vorhandene Werte bleiben unverändert.${kopf ? `<br>Spalten der Datei: ${esc(kopf)}` : ""}</p><div class="reihe">${Object.entries(x.felder).map(([f, n]) => Sel(f, `${FEHLT[f]} (fehlt bei ${n})`, o[f], "", "bitte wählen", "data-fuell")).join("")}<button class="p" data-a="fuellen" data-id="${esc(id)}">Übernehmen und prüfen</button></div>${x.felder.richtung ? `<p class="klein leise">„Versendet inklusive empfangen“: Jede Menge zählt als versendet und als empfangen, in der Gesamtmenge also zweimal.</p>` : ""}</div>`;
  }
  return h;
}
async function pruefen() {
  const a = aw(), v = sichtbar(), be = bmap(), ausw = v.filter(x => S.wahl.has(x.p.id)), fuell = await fehlendesJeBeleg();
  return `<h1>Positionen prüfen</h1><p>${a.ok.length} von ${a.alle.length} Positionen sind geprüft. Vollständige und eindeutige Positionen prüft die App selbst, hier bleiben nur die Ausnahmen.</p>${offenHinweis(a)}${fuell}<div class="reihe"><label class="f" style="flex:0 1 230px">Anzeigen<select data-c="filter">${opt({ offen: `offen (${a.offen.length})`, geprueft: `geprüft (${a.ok.length})`, ergaenzt: `aus Stoffliste ergänzt (${a.alle.filter(hatErg).length})`, doppelt: `mögliche Doppelte (${a.duplikate.size})`, alle: `alle (${a.alle.length})` }, S.filter)}</select></label><label class="f">Suchen<input type="search" data-c="suche" value="${esc(S.suche)}" placeholder="UN-Nummer, Beleg, Benennung, Grund"></label><button data-a="posNeu">Position von Hand</button></div>
  <div class="reihe mitte"><label class="wahlk"><input type="checkbox" data-c="alleWahl"${ausw.length && ausw.length === v.length ? " checked" : ""}>alle ${v.length} auswählen</label>${ausw.length ? `<strong>${ausw.length} ausgewählt</strong><button data-a="sammelSetzen">Angabe setzen</button><button data-a="sammelOk">Bestätigen</button><button class="gef" data-a="sammelWeg">Löschen</button>` : ""}</div>
  ${v.length ? `<div class="scroll"><table class="daten"><thead><tr><th></th><th>Nr.</th><th>Status</th><th>Datum</th><th>Beleg</th><th>Richtung</th><th>Verkehrsträger</th><th>UN / Benennung</th><th>Klasse</th><th>VG</th><th class="r">Menge</th><th class="r">Tonnen</th><th>Art</th><th>Grund</th></tr></thead><tbody>${v.slice(0, S.menge).map(({ p, e }) => `<tr class="${e.status === "offen" ? "offen" : ""}" data-a="posAuf" data-id="${p.id}"><td><input type="checkbox" data-c="wahl" data-id="${p.id}" aria-label="Nr. ${p.lfd} auswählen"${S.wahl.has(p.id) ? " checked" : ""}></td><td><a href="#pruefen/${p.id}">${p.lfd}</a></td><td><span class="marke ${e.status}">${e.status === "offen" ? "offen" : "geprüft"}</span></td><td>${e.zeitraum ? `<small>GJ ${a.gj.name}</small>` : datumDe(p.datum)}</td><td>${esc(p.belegnr)}<br><small class="leise">${esc(ber.quelleText(p, be))}</small></td><td>${RICHTUNGEN[p.richtung] || ""}</td><td>${p.verkehr.map(m => VERKEHR[m].kurz).join(", ")}</td><td>${p.un}<br><small>${mitErg(p, e, "benennung")}</small></td><td>${mitErg(p, e, "klasse")}</td><td>${mitErg(p, e, "vg")}</td><td class="r">${p.menge ? Dez.von(p.menge).deVoll() : ""} ${esc(p.einheit || p.einheitRoh)}<br><small>${MENGENARTEN[p.mengenart] || ""}</small></td><td class="r">${e.t ? e.t.de() : "–"}</td><td>${ARTEN[p.art]}</td><td>${e.gruende.map(g => e.status === "offen" ? `<mark>${esc(g.text)}</mark>` : `<small>bestätigt: ${esc(g.text)}</small>`).join("<br>")}${e.info.filter(t => !/^(Jahresliste|Klasse nach ADR)/.test(t)).map(t => `<br><small class="leise">${esc(t)}</small>`).join("")}</td></tr>`).join("")}</tbody></table></div>${v.length > S.menge ? `<button data-a="mehr">Weitere ${Math.min(150, v.length - S.menge)} von ${v.length - S.menge} anzeigen</button>` : ""}` : `<p>Keine Positionen in dieser Ansicht.</p>`}`;
}
function position(id) {
  const x = aw().alle.find(y => y.p.id === id); if (!x) return `<h1>Position nicht gefunden</h1><a class="knopf" href="#pruefen">Zur Liste</a>`;
  const { p, e } = x, h = f => { const x = e.ergaenzt[f]; return x ? `<span class="herk erg">${esc(x.wert)}<small>ergänzt aus ${esc(x.quelle)}${x.fundstelle ? ", " + esc(x.fundstelle) : ""}</small></span>` : `<span class="herk">${esc(p.herkunft?.[f] || "")}</span>`; }, gelb = re => e.status === "offen" && e.gruende.some(g => re.test(g.code)) ? "class=\"gelb\"" : "", v = sichtbar().map(y => y.p.id), i = v.indexOf(id);
  const S2 = (n, l, o, w, leer, re) => `<label class="f">${l}<select name="${n}" data-p ${gelb(re)}>${opt(o, w, leer)}</select>${h(n)}</label>`, F2 = (n, l, w, re, o = {}) => F(n, l, w, { ...o, x: `data-p ${gelb(re)} ${o.x || ""}`, nach: h(n) });
  const stoffe = ["ADR", ...p.verkehr.filter(m => m !== "ADR" && e.stoffe[m]?.liste)].map(m => { const s = e.stoffe[m]; if (!s) return ""; const mehr = (s.moeglich || []).length > 1;
    return `<h3>${VERKEHR[m].name}${s.liste ? `: Ausgabe ${esc(s.liste.ausgabe)}` : ""}</h3>${mehr ? Sel("ausgabe:" + m, "Anwendbare Ausgabe", Object.fromEntries(s.moeglich.map(l => [l.id, `${l.ausgabe} (gültig bis ${datumDe(l.bis)}${l.bis < p.datum ? ", Übergangsfrist bis " + datumDe(l.uebergangBis) : ""})`])), p.stoff?.[m]?.listeId || s.liste?.id, undefined, "data-s") : ""}
    ${!s.liste ? `<p><mark>Keine Stoffliste hinterlegt – ${NICHT_NACHSCHLAGBAR}</mark></p>` : !s.eintraege.length ? `<p><mark>${p.un ? `UN ${p.un} nicht in der Liste` : "UN-Nummer fehlt"} – ${NICHT_NACHSCHLAGBAR}</mark></p>` : `<div class="scroll"><table class="daten klein"><thead><tr><th></th><th>Benennung</th><th>Klasse</th><th>Code</th><th>VG</th><th>Bef.-Kat.</th><th>Hinweis</th><th>Fundstelle</th></tr></thead><tbody>${s.eintraege.map(z => `<tr class="${s.eintrag?.nr === z.nr ? "an" : ""}"><td><input type="radio" name="eintrag:${m}" data-s value="${z.nr}" aria-label="Eintrag wählen"${s.eintrag?.nr === z.nr ? " checked" : ""}></td><td>${esc(z.name)}</td><td>${esc(z.klasse)}</td><td>${esc(z.code)}</td><td>${z.vg || "–"}</td><td>${z.bk || "–"}</td><td>${z.hinweis ? `<mark>${esc(z.hinweis)}</mark>` : ""}</td><td>${esc(z.fundstelle)}</td></tr>`).join("")}</tbody></table></div>${s.eintrag && s.eintraege.length > 1 ? `<button data-a="gleiche" data-id="${id}" data-m="${m}">Auswahl auf gleiche Positionen übernehmen</button>` : ""}`}`; }).join("");
  const dup = aw().duplikate.get(id);
  return `<div class="reihe mitte"><a class="knopf" href="#pruefen">Zur Liste</a><button data-a="gehe" data-id="${v[i - 1] || ""}"${i > 0 ? "" : " disabled"}>Vorherige</button><button data-a="gehe" data-id="${i < 0 ? v[0] || "" : v[i + 1] || ""}"${(i < 0 && v.length) || v[i + 1] ? "" : " disabled"}>Nächste</button><strong>Position ${p.lfd}</strong><span class="marke ${e.status}">${e.status === "offen" ? "offen" : e.bestaetigt ? "geprüft (bestätigt)" : "geprüft"}</span></div>
  <div class="teil"><div>
  ${e.gruende.length ? `<div class="${e.status === "offen" ? "hin" : "karte"}"><strong>${e.status === "offen" ? "Offen, weil:" : "Bestätigte Hinweise:"}</strong><ul>${e.gruende.map(g => `<li>${esc(g.text)}</li>`).join("")}</ul>${e.status === "offen" ? (e.hart ? `<p style="margin:8px 0 0">Bitte zuerst die fehlenden Angaben ergänzen. Danach können Sie bestätigen.</p>` : `<div class="reihe" style="margin:10px 0 0">${F("notiz", "Nachweis oder Notiz (freiwillig)", p.bestaetigung?.notiz || "")}<button class="p" data-a="posOk" data-id="${id}">Geprüft und bestätigt</button></div>`) : `<p style="margin:8px 0 0" class="klein">Bestätigt am ${new Date(p.bestaetigung.zeit).toLocaleString("de-DE")}${p.bestaetigung.notiz ? ": " + esc(p.bestaetigung.notiz) : ""} <button class="text" data-a="posAuf2" data-id="${id}">Bestätigung aufheben</button></p>`}${dup ? `<div class="reihe" style="margin:8px 0 0"><button data-a="zusammen" data-id="${id}">Mit Nr. ${dup} zusammenführen (Verkehrsträger ergänzen)</button></div>` : ""}</div>` : ""}
  ${e.info.length ? `<p class="klein leise">Hinweis: ${e.info.map(esc).join(" · ")}</p>` : ""}
  <div class="karte" data-pos="${id}"><div class="raster">
  ${F2("datum", "Beförderungsdatum (TT.MM.JJJJ)", datumDe(p.datum), /^datum|^gj|:datum/, { x: 'inputmode="numeric" placeholder="TT.MM.JJJJ"' })}${F2("belegnr", "Belegnummer", p.belegnr, /:belegnr/)}${S2("richtung", "Versendet / empfangen", RICHTUNGEN, p.richtung, "nicht belegt", /richtung/)}${S2("art", "Beförderungsart", ARTEN, p.art, undefined, /art_1136|:art$/)}
  ${F2("un", "UN-Nummer", p.un, /^un$|:un$|un_unbekannt/, { x: 'inputmode="numeric"' })}${F2("benennung", "Benennung", p.benennung, /benennung/, { k: "w2" })}${F2("klasse", "Klasse (laut Beleg)", p.klasse, /klasse/)}${S2("vg", "Verpackungsgruppe", { I: "I", II: "II", III: "III" }, p.vg, "keine / nicht angegeben", /vg/)}
  ${F2("menge", "Menge", zahlDe(p.menge), /^menge$|:menge/, { x: 'inputmode="decimal"' })}${S2("einheit", "Einheit", Object.fromEntries(Object.keys(EINHEITEN).map(k => [k, k])), p.einheit, p.einheitRoh ? `„${p.einheitRoh}“ – bitte wählen` : "nicht belegt", /einheit/)}${S2("mengenart", "Mengenart", MENGENARTEN, p.mengenart, "nicht belegt", /mengenart/)}${F2("dichte", "Dichte in kg/l (nur belegt)", zahlDe(p.dichte), /dichte|gas_liter/, { x: 'inputmode="decimal"' })}
  ${F2("befoerderungseinheit", "Beförderungseinheit (für 1.1.3.6)", p.befoerderungseinheit, /$^/)}<label class="f">Tonnen (berechnet)<output style="font-size:19px;font-weight:600;color:var(--t);padding:7px 0">${e.t ? ber.tonnenText(e.t, true) : "–"}</output></label>
  </div><div style="margin-top:12px" ${gelb(/^verkehr|:verkehr/)}>Verkehrsträger: ${MODI.map(m => `<label class="wahlk"><input type="checkbox" name="verkehr" value="${m}" data-p${p.verkehr.includes(m) ? " checked" : ""}>${VERKEHR[m].name}</label>`).join("")}</div>
  <p class="klein leise" style="margin:10px 0 0">Quelle: ${esc(ber.quelleText(p, bmap()))}</p></div>
  <div class="karte"><h2>Einträge der Stoffliste</h2><p class="klein leise">Die Klasse nach ADR gilt für alle Verkehrsträger.</p>${stoffe}</div>
  <div class="reihe"><button data-a="posKopie" data-id="${id}">Duplizieren</button><button class="gef" data-a="posWeg" data-id="${id}">Position löschen</button></div></div>
  <aside class="original" id="original" aria-label="Originalbeleg"><p class="leise">Originalbeleg wird geladen …</p></aside></div>`;
}
let ansicht = { id: "", seite: 1, gross: false, doc: null };
async function original(p) {
  const el = $("#original"); if (!el || !p) return; const q = p.quelle || {}, zitat = (q.zitat ? `<p class="klein"><strong>Ausgelesene Zeile:</strong> ${esc(q.zitat)}</p>` : "") + (q.absender || q.empfaenger ? `<p class="klein leise">Absender: ${esc(q.absender || "–")} · Empfänger: ${esc(q.empfaenger || "–")}</p>` : "");
  if (!q.belegId) { el.innerHTML = "<p>Von Hand erfasst, kein Originalbeleg hinterlegt.</p>"; return; }
  const d = await db.hole("dateien", q.belegId), b = S.belege.find(x => x.id === q.belegId); if (!el.isConnected) return; if (!d) { el.innerHTML = "<p><mark>Originalbeleg ist nicht mehr vorhanden.</mark></p>"; return; }
  if (d.typ === "tabelle") {
    const bl = (await tab.leseTabelle(d.daten, b.name)).find(x => !q.blatt || x.name === q.blatt), i = bl.zeilen.findIndex(z => z.nr === q.zeile), k = b.kopfZeile !== undefined ? bl.zeilen.find(z => z.nr === b.kopfZeile) : null, z = [...(k ? [k] : []), ...bl.zeilen.slice(Math.max(0, i - 6), i + 8).filter(x => x !== k)];
    el.innerHTML = `<p><strong>${esc(b.name)}</strong>, Zeile ${q.zeile}</p><div class="scroll"><table class="daten klein"><tbody>${z.map(r => `<tr class="${r.nr === q.zeile ? "an" : ""}"><th>${r.nr}</th>${r.werte.map(w => `<td>${esc(tab.anzeige(w))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`; return;
  }
  const leiste = n => `<div class="reihe mitte" style="margin:0 0 8px"><strong style="overflow-wrap:anywhere">${esc(b?.name || "")}</strong>${n > 1 ? `<button data-a="blaettern" data-r="-1"${ansicht.seite < 2 ? " disabled" : ""}>‹</button><span>Seite ${ansicht.seite} von ${n}</span><button data-a="blaettern" data-r="1"${ansicht.seite >= n ? " disabled" : ""}>›</button>` : ""}<button data-a="zoom">${ansicht.gross ? "Ganze Breite" : "Vergrößern"}</button></div>${zitat}`;
  if (ansicht.id !== p.id) ansicht = { ...ansicht, id: p.id, seite: q.seite || 1 };
  if (d.typ !== "application/pdf") { ansicht.seite = 1; const u = URL.createObjectURL(new Blob([d.daten], { type: d.typ })); el.innerHTML = leiste(1) + `<div class="blatt ${ansicht.gross ? "" : "passt"}"><img src="${u}" alt="Originalbeleg"></div>`; el.querySelector("img").onload = () => URL.revokeObjectURL(u); return; }
  await pdfSeite(el, d, leiste, q.belegId);
}
async function pdfSeite(el, d, leiste, id) {
  if (ansicht.docId !== id) { ansicht.doc?.loadingTask.destroy(); ansicht.doc = await pdfOeffnen(d.daten); ansicht.docId = id; }
  const doc = ansicht.doc; ansicht.seite = Math.min(Math.max(1, ansicht.seite), doc.numPages); const s = await doc.getPage(ansicht.seite), v = s.getViewport({ scale: 2 }), c = document.createElement("canvas"); c.width = v.width; c.height = v.height;
  await s.render({ canvas: c, canvasContext: c.getContext("2d"), viewport: v }).promise; if (!el.isConnected) return; el.innerHTML = leiste(doc.numPages) + `<div class="blatt ${ansicht.gross ? "" : "passt"}"></div>`; el.querySelector(".blatt").append(c);
}
function setzeFeld(p, f, roh) { // liefert false, wenn die Eingabe nicht lesbar ist
  let w = roh;
  if (f === "datum") { w = parseDatum(roh); if (roh && !w) return false; } else if (f === "un") { w = normUN(roh); if (roh && !w) return false; } else if (f === "menge" || f === "dichte") { const z = parseZahl(roh); if (roh.trim() && z.wert === null) return false; w = z.wert ?? ""; } else if (typeof roh === "string") w = roh.trim();
  p[f] = w; p.herkunft = { ...p.herkunft, [f]: "Eingabe" }; if (f === "einheit" && w) p.einheitRoh = "";
  if (f === "un" || f === "datum") p.stoff = {};
  p.hinweise = (p.hinweise || []).filter(h => !h.code.endsWith(":" + f)); return true;
}
async function posNeu() { lfdN = null; const p = { ...tab.leerePosition(), id: db.neueId(), kundeId: S.kundeId, jahr: S.jahr, lfd: naechste(), quelle: {} }; for (const [f, w] of Object.entries(S.vorgabe)) if (w.length) { p[f] = structuredClone(w); p.herkunft[f] = "Vorgabe beim Import"; } await speichern("positionen", p); S.positionen.push(p); location.hash = "pruefen/" + p.id; }
async function loeschePos(ids) { const w = new Set(ids); await db.loesche("positionen", ...ids); S.positionen = S.positionen.filter(p => !w.has(p.id)); ids.forEach(i => S.wahl.delete(i)); neu(); }

// ───────── 4. Auswerten
let diag = [];
function auswertenS() {
  const a = aw(), H = b => ber.alsHtml(b, esc), ab = ber.bloeckeAB(a.regulaer, true), st = a.stufe; diag = alleDiagramme(a, jahre()); const pk = punkte(a.alle), hin = offenHinweis(a);
  return `<h1>Auswertung ${esc(a.kunde.name)}, Geschäftsjahr ${a.gj.name}</h1>${hin}
  <h2>D. Mengenstufe nach § 8 Abs. 5 GbV</h2><div class="kz"><div><span>Mengenstufe</span><b id="stufe">${st.text}</b><span>${ber.tonnenText(st.t, true)} versendet und empfangen, ohne reinen Luftverkehr</span></div><div><span>Mit den Mengen aus Abschnitt C ergäbe sich</span><b>${st.textMitC}</b><span>${ber.tonnenText(st.tMitC, true)}</span></div><div><span>Luftverkehr (nicht eingerechnet)</span><b>${ber.tonnenText(st.luft)}</b><span>${st.luftKombiniert.istNull ? "nur mit IATA-DGR belegte Sendungen" : `weitere ${ber.tonnenText(st.luftKombiniert)} kombiniert mit anderem Verkehrsträger, in der Stufe enthalten`}${st.luftC.istNull ? "" : `; Abschnitt C: ${ber.tonnenText(st.luftC)}`}</span></div><div><span>Frist für den Jahresbericht</span><b>${datumDe(a.frist)}</b></div></div>
  <div class="karte"><h2>A. Reguläre Beförderungen je Klasse</h2>${H(ab.a)}</div>
  <div class="karte"><h2>B. Reguläre Beförderungen je Verkehrsträger</h2><p class="klein">Sendungen mit mehreren Verkehrsträgern erscheinen bei jedem Verkehrsträger, zählen in A aber nur einmal.</p>${H(ab.b)}</div>
  <div class="karte"><h2>C. LQ, EQ und 1.1.3.6 ADR</h2><p class="klein leise">${esc(ber.offenSatz(a))}</p>${["LQ", "EQ", "1136"].map(x => { const c = ber.bloeckeAB(a.sonder[x], false); return `<h3>${ARTEN[x]}</h3>` + (a.sonder[x].a.anzahl ? H([...c.a, ...c.b]) : "<p>Keine geprüften Mengen vorhanden.</p>"); }).join("")}</div>
  <div class="karte"><h2>Punkteberechnung nach 1.1.3.6 ADR je Beförderungseinheit</h2><p class="klein leise">${esc(PUNKTE_MENGE)}</p>${pk.length ? pk.map((g, i) => `<h3>${esc(g.einheit)}, ${datumDe(g.datum)}</h3><div class="scroll"><table class="daten klein"><thead><tr><th>Nr.</th><th>UN</th><th>Bef.-Kat.</th><th class="r">Menge</th><th class="r">Faktor</th><th class="r">Punkte</th></tr></thead><tbody>${g.zeilen.map(z => `<tr><td><a href="#pruefen/${z.p.id}">${z.p.lfd}</a></td><td>${z.p.un}</td>${z.fehler ? `<td colspan="4"><mark>${esc(z.fehler)}</mark></td>` : `<td>${z.bk === "1a" ? "1, Fußnote a)" : z.bk}</td><td class="r">${z.menge.deVoll()} ${z.einheit}</td><td class="r">${z.faktor ?? "–"}</td><td class="r">${z.punkte ? z.punkte.deVoll() : "–"}</td>`}</tr>`).join("")}<tr><td colspan="5"><strong>Summe</strong></td><td class="r"><strong>${g.summe.deVoll()}</strong></td></tr></tbody></table></div><p>${g.ok === null ? `<mark>Nicht vollständig berechenbar: ${esc(g.probleme.join("; "))}</mark>` : g.ok ? "Die höchstzulässigen Mengen nach 1.1.3.6.3 bzw. 1.1.3.6.4 ADR werden rechnerisch eingehalten. Maßeinheit bitte je Stoff prüfen." : g.null0 ? "<strong>Beförderungskategorie 0: höchstzulässige Menge 0 – 1.1.3.6 ADR nicht anwendbar.</strong>" : "<strong>Grenze nach 1.1.3.6 ADR überschritten.</strong>"} <span class="leise klein">${esc(g.quellen.join("; "))}</span></p>${g.ok ? `<button data-a="als1136" data-ids="${g.zeilen.filter(z => z.p.art === "regulaer").map(z => z.p.id).join(",")}"${g.zeilen.some(z => z.p.art === "regulaer") ? "" : " disabled"}>Als 1.1.3.6 ADR befördert bestätigen</button>` : ""}`).join("") : "<p>Keine Beförderungseinheiten erfasst. Tragen Sie dazu bei den Positionen im Feld „Beförderungseinheit“ ein Kennzeichen oder eine Tour ein. Die App ordnet 1.1.3.6 ADR nie selbst zu.</p>"}</div>
  <h2>Diagramme</h2>${diag.map((d, i) => `<div class="karte diagramm">${d.svg}${d.leer ? "" : `<button data-a="png" data-i="${i}" style="margin-top:8px">Als PNG speichern</button>`}</div>`).join("")}
  <div class="karte"><h2>E. Offene Positionen</h2>${a.offen.length ? `<div class="scroll"><table class="daten klein"><thead><tr><th>Nr.</th><th>Quelle</th><th>Position</th><th>Grund</th></tr></thead><tbody>${a.offen.slice(0, 300).map(({ p, e }) => `<tr class="offen"><td><a href="#pruefen/${p.id}">${p.lfd}</a></td><td>${esc(ber.quelleText(p, bmap()))}</td><td>UN ${p.un || "?"}, ${p.menge ? Dez.von(p.menge).deVoll() : "–"} ${esc(p.einheit || p.einheitRoh)}</td><td>${esc(e.gruende.map(g => g.text).join("; "))}</td></tr>`).join("")}</tbody></table></div>${a.offen.length > 300 ? `<p>Die ersten 300 von ${a.offen.length}. Vollständig im Bericht und unter „Prüfen“.</p>` : ""}` : "<p>Keine offenen Positionen.</p>"}</div>
  <a class="knopf p" href="#bericht">Weiter zum Bericht</a>`;
}

// ───────── 5. Bericht
const berichtId = () => S.kundeId + ":" + S.jahr;
const bericht = () => S.berichte.find(b => b.id === berichtId()) || { id: berichtId(), erstellungsdatum: "", ort: "", unfaelle: { status: "", liste: [] }, sonstiges: "", abschnitte: [], sicherung: { status: "", text: "" } };
/** Abgewählte Diagramme (ids). Ohne eigene Wahl gilt die des Vorjahresberichts, sonst erscheinen alle. */
const ohneDiagramme = () => bericht().ohneDiagramme || S.berichte.find(b => b.id === S.kundeId + ":" + (S.jahr - 1))?.ohneDiagramme || [];
const berichtDiagramme = a => { const o = ohneDiagramme(); return alleDiagramme(a, jahre()).filter(x => !x.leer && !o.includes(x.id)); };
const diagrammWahl = f => berichtAendern(d => { d.ohneDiagramme = f([...ohneDiagramme()]); });
const TITEL = ["Verpackungen und Beförderungsarten", "Verkehrsträger und Verantwortlichkeiten", "Freistellungen und Erleichterungen, die angewendet wurden", "Verantwortlichkeiten nach GGVSEB/ADR/IMDG-Code/IATA-DGR", "Gefahrgutorganisation und Ansprechpartner", "Ausbildungsstand und Unterweisung des Personals", "Schulungsmaßnahmen", "Erreichte Teilziele im Berichtsjahr", "Überwachungsdichte", "Sicherungsplan", "24-h-Notrufnummer", "Kontrollen durch den Gefahrgutbeauftragten", "Bußgeldverfahren, Mängelberichte, meldepflichtige Ereignisse", "Unterlagen", "Vertreterregelung", "Einhaltung der Unternehmerpflichten", "Besondere Hinweise"];
const profil = () => S.profile.find(p => p.id === kunde().profilId);
function berichtS() {
  const a = aw(), d = bericht(), alleD = alleDiagramme(a, jahre()), ohneD = ohneDiagramme(), offenT = d.abschnitte.filter(x => x.pruefen && !x.geprueft).length, pr = profil(), vorj = S.berichte.find(b => b.id === S.kundeId + ":" + (S.jahr - 1)), u = d.unfaelle;
  const hat5 = d.abschnitte.some(x => (x.ort || "5") === "5" && x.text.trim());
  return `<h1>Jahresbericht ${a.gj.name}</h1>${offenHinweis(a)}<p>Frist: <strong>${datumDe(a.frist)}</strong>${fristText(a.frist)}</p>
  <div id="bform"><div class="karte"><h2>Kopfdaten</h2><div class="raster">${F("erstellungsdatum", "Erstellungsdatum (TT.MM.JJJJ)", datumDe(d.erstellungsdatum), { x: 'data-b inputmode="numeric"' })}${F("ort", "Ort der Unterschrift", d.ort, { x: "data-b" })}<label class="f w2">Briefkopf und Gefahrgutbeauftragter<select data-c="profil">${opt(Object.fromEntries(S.profile.map(p => [p.id, p.name])), kunde().profilId, "noch nicht gewählt")}</select></label></div>${pr ? "" : `<p style="margin-top:10px"><mark>Es ist kein Briefkopf gewählt.</mark> <a href="#einstellungen">Briefkopf anlegen</a></p>`}</div>
  <div class="karte"><h2>4. Unfälle mit Unfallbericht nach 1.8.3.6 ADR/RID/ADN</h2>${[["keine", "Kein Unfallbericht erforderlich"], ["ja", "Unfallbericht(e) erstellt"]].map(([w, t]) => `<label class="wahlk"><input type="radio" name="unfall" data-b value="${w}"${u.status === w ? " checked" : ""}>${t}</label>`).join("")}${u.status ? "" : " <mark>noch offen</mark>"}
  ${u.status === "ja" ? `${u.liste.map((x, i) => `<div class="reihe" style="margin-top:10px">${F("u:datum:" + i, "Datum", datumDe(x.datum), { x: "data-b" })}${F("u:art:" + i, "Art des Unfalls", x.art, { x: "data-b" })}<label class="f" style="flex:2 1 300px">Beschreibung<input name="u:text:${i}" data-b value="${esc(x.text)}"></label><button class="gef" data-a="unfallWeg" data-i="${i}">Entfernen</button></div>`).join("")}<button data-a="unfallNeu" style="margin-top:10px">Unfall hinzufügen</button>` : ""}</div>
  <div class="karte"><h2>5. Sonstige Angaben zur Beurteilung der Sicherheitslage</h2>${vorj ? `<div class="reihe mitte"><button data-a="vorjahr">Texte aus dem Vorjahr übernehmen</button><small class="leise">Bitte danach auf Aktualität prüfen.</small></div>` : ""}<label class="f">Angaben${d.sonstiges.trim() ? "" : hat5 ? " (freiwillig, weitere Abschnitte sind vorhanden)" : " (Pflichtfeld, noch leer)"}<textarea name="sonstiges" data-b ${d.sonstiges.trim() || hat5 ? "" : 'class="gelb"'}>${esc(d.sonstiges)}</textarea></label>
  <h3>Weitere Abschnitte</h3><p class="klein leise">Platzhalter wie {Firma} oder {Jahr} füllt die App im Bericht aus. Zeilen mit „- “ werden zur Aufzählung.</p><div class="reihe mitte"><button class="p" data-a="bausteineRein">Textbausteine einfügen</button>${offenT ? `<button data-a="texteOk">Alle ${offenT} Texte bestätigen</button><mark>${offenT} noch nicht bestätigt</mark>` : ""}</div><datalist id="titel">${TITEL.map(t => `<option value="${esc(t)}">`).join("")}</datalist>${d.abschnitte.map((x, i) => `<div style="margin-bottom:12px"><div class="reihe">${`<label class="f">Überschrift<input name="a:titel:${i}" data-b list="titel" value="${esc(x.titel)}"></label>`}${Sel("a:ort:" + i, "Erscheint in", bau.ORTE, x.ort || "5", undefined, "data-b")}<button class="gef" data-a="abschnittWeg" data-i="${i}">Entfernen</button></div>${x.hinweis ? `<p class="klein leise">Hinweis: ${esc(x.hinweis)}</p>` : ""}<textarea name="a:text:${i}" data-b aria-label="Text zu ${esc(x.titel)}"${x.pruefen && !x.geprueft ? ' class="gelb"' : ""} style="min-height:${Math.min(320, 60 + 22 * (x.text.length / 90 + x.text.split("\n").length))}px">${esc(x.text)}</textarea>${bau.felder(x.text).length ? `<div class="kreuze">${bau.felder(x.text).map((f, k) => `<label class="wahlk"><input type="checkbox" data-c="kreuz" data-i="${i}" data-k="${k}"${f.an ? " checked" : ""}>${esc(f.name)}</label>`).join("")}</div>` : ""}${x.pruefen ? `<label class="wahlk"><input type="checkbox" data-c="textOk" data-i="${i}"${x.geprueft ? " checked" : ""}>Text trifft für ${esc(a.gj.name)} zu</label>` : ""}</div>`).join("")}<button data-a="abschnittNeu">Abschnitt hinzufügen</button></div>
  <div class="karte"><h2>6. Beförderungen nach 1.10.3 ADR/RID/ADN oder 1.4.3 IMDG-Code</h2>${[["ja", "beteiligt"], ["nein", "nicht beteiligt"]].map(([w, t]) => `<label class="wahlk"><input type="radio" name="sicherung" data-b value="${w}"${d.sicherung.status === w ? " checked" : ""}>${t}</label>`).join("")}${d.sicherung.status ? "" : " <mark>noch offen</mark>"}<label class="f">Ergänzung (freiwillig)<textarea name="sicherungText" data-b style="min-height:70px">${esc(d.sicherung.text)}</textarea></label></div></div>
  <div class="karte" id="dwahl"><h2>7. Diagramme im Bericht</h2><p class="klein leise">Nur angehakte Diagramme erscheinen in Word, PDF und Vorschau. Die Auswahl gilt für diesen Kunden und wird im nächsten Geschäftsjahr übernommen.</p><div class="dwahl">${alleD.map(x => `<label class="${x.leer ? "leer" : ""}"><span><input type="checkbox" data-c="diagramm" value="${x.id}"${!x.leer && !ohneD.includes(x.id) ? " checked" : ""}${x.leer ? " disabled" : ""}>${esc(x.titel)}${x.leer ? " <small>(keine Daten, erscheint nicht)</small>" : ""}</span>${x.leer ? "" : x.svg}</label>`).join("")}</div><div class="reihe mitte" style="margin:12px 0 0"><button data-a="diagrammeAlle">Alle auswählen</button><button data-a="diagrammeKeine">Keine</button></div></div>
  <div class="karte"><h2>Export</h2><div class="reihe mitte"><button class="p" data-a="export" data-t="docx">Word</button><button class="p" data-a="export" data-t="pdf">PDF</button><button data-a="export" data-t="xlsx">Rohdaten als Excel</button></div><p class="klein leise" style="margin:0">Leere Pflichtfelder erscheinen im Bericht gelb als „[ERGÄNZEN: …]“.</p></div>
  <h2>Vorschau</h2><article class="bericht" id="vorschau">${ber.alsHtml(ber.berichtBloecke({ a, bericht: d, profil: pr, belege: bmap(), bilder: berichtDiagramme(a) }), esc)}</article>`;
}
async function berichtAendern(f) { const d = structuredClone(bericht()); f(d); d.kundeId = S.kundeId; d.jahr = S.jahr; await db.speichere("berichte", d); S.berichte = [...S.berichte.filter(b => b.id !== d.id), d]; const y = scrollY; await zeige(); scrollTo(0, y); }
async function berichtFeld(el) {
  const [t, f, i] = el.name.split(":"), v = el.value; let datum;
  if (el.name === "erstellungsdatum" || f === "datum") { datum = parseDatum(v); if (v && !datum) return melde("Bitte das Datum als TT.MM.JJJJ eingeben.", true); }
  await berichtAendern(d => { if (t === "erstellungsdatum") d.erstellungsdatum = datum; else if (t === "unfall") { d.unfaelle.status = v; if (v === "ja" && !d.unfaelle.liste.length) d.unfaelle.liste.push({ datum: "", art: "", text: "" }); } else if (t === "u") d.unfaelle.liste[i][f] = f === "datum" ? datum : v; else if (t === "a") d.abschnitte[i][f] = v; else if (t === "sicherung") d.sicherung.status = v; else if (t === "sicherungText") d.sicherung.text = v; else d[t] = v; });
}
async function exportiere(t) {
  const a = aw(), pr = profil(), name = dateiname(`Jahresbericht_${a.gj.name.replace("/", "-")}_${a.kunde.name}`); melde("Datei wird erstellt …");
  if (t === "xlsx") return herunterladen(await ber.alsExcel(a, bmap()), name + "_Rohdaten.xlsx");
  const bl = ber.berichtBloecke({ a, bericht: bericht(), profil: pr, belege: bmap(), bilder: await ber.bilderPng(berichtDiagramme(a)) }), titel = `Jahresbericht ${a.gj.name} – ${a.kunde.name}`;
  herunterladen(await (t === "pdf" ? ber.alsPdf : ber.alsWord)(bl, pr, titel), name + "." + t);
}

// ───────── Textbausteine
const bausteineSpeichern = async l => { await db.speichere("einstellungen", { id: "bausteine", liste: l }); S.bausteine = l; await zeige(); };
function bausteineS() {
  const l = S.bausteine, v = [...new Set(l.map(b => b.variante))];
  return `<h1>Textbausteine</h1><p>Eigene Texte für den Bericht. Sie bleiben auf diesem Gerät und sind in der Sicherung enthalten.</p><div class="karte"><div class="reihe mitte"><label class="knopf p">Bausteindatei importieren<input type="file" data-c="bausteine" accept=".json,application/json" hidden></label><button data-a="bsNeu">Neuer Baustein</button>${l.length ? `<button data-a="bsExport">Als Datei speichern</button>` : ""}</div>
  <p class="klein leise">Platzhalter: ${Object.entries(bau.PLATZHALTER).map(([k, t]) => `<strong>{${k}}</strong> ${esc(t)}`).join(" · ")}. „- “ am Zeilenanfang ergibt eine Aufzählung, „[ ] Text“ ein Ankreuzfeld.</p></div>
  ${l.length ? v.map(x => `<div class="karte"><h2>${esc(x)}</h2><ul class="liste">${l.filter(b => b.variante === x).map(b => `<li><span><strong>${esc(b.titel)}</strong><br><small class="leise">${esc(bau.ORTE[b.ort])}${b.pruefen ? " · je Bericht zu bestätigen" : ""}</small><br><small>${esc(b.text.slice(0, 130))}${b.text.length > 130 ? " …" : ""}</small></span><button data-a="bsEdit" data-id="${esc(b.id)}">Bearbeiten</button><button class="gef" data-a="bsWeg" data-id="${esc(b.id)}">Löschen</button></li>`).join("")}</ul></div>`).join("") : `<div class="karte"><p>Noch keine Textbausteine vorhanden.</p></div>`}`;
}
async function bausteineLesen(file) {
  const n = bau.lies(await file.text()), da = n.filter(b => S.bausteine.some(x => x.id === b.id)).length;
  const ersetzen = da > 0 && await frage(`${da} dieser Bausteine sind schon vorhanden. Durch die Fassung aus der Datei ersetzen? Bei „Abbrechen“ bleiben Ihre Fassungen, nur neue kommen dazu.`, "Ersetzen"), m = bau.mische(S.bausteine, n, ersetzen);
  await bausteineSpeichern(m.liste); melde(`${m.dazu} Bausteine hinzugefügt${m.ersetzt ? `, ${m.ersetzt} ersetzt` : ""}.`);
}
async function bausteinDialog(b) {
  const r = await dialog(`<h2>Textbaustein</h2><div class="raster">${F("titel", "Überschrift", b.titel || "", { x: "required" })}${F("variante", "Gruppe", b.variante || "Allgemein")}${Sel("ort", "Erscheint in", bau.ORTE, b.ort || "5")}</div><label class="f" style="margin-top:12px">Text<textarea name="text" required style="min-height:260px">${esc(b.text || "")}</textarea></label><label class="wahlk"><input type="checkbox" name="pruefen"${b.pruefen === false ? "" : " checked"}>In jedem Bericht bestätigen lassen (enthält Aussagen zum Kunden oder Jahr)</label>`, [["", "Abbrechen"], ["ok", "Speichern", "p"]]);
  if (r.wert !== "ok") return; const d = r.daten, n = { id: b.id || db.neueId(), titel: d.titel.trim(), variante: d.variante.trim() || "Allgemein", ort: d.ort, text: d.text.replace(/\r/g, "").trim(), pruefen: !!d.pruefen, hinweis: b.hinweis || "" };
  if (!n.titel || !n.text) throw new Error("Bitte Überschrift und Text eingeben.");
  await bausteineSpeichern(b.id ? S.bausteine.map(x => x.id === b.id ? n : x) : [...S.bausteine, n]);
}
async function bausteineRein() {
  if (!S.bausteine.length) { if (await frage("Es sind noch keine Textbausteine vorhanden. Jetzt eine Bausteindatei importieren?", "Zu den Textbausteinen")) location.hash = "bausteine"; return; }
  const da = new Set(bericht().abschnitte.map(x => x.baustein)), v = [...new Set(S.bausteine.map(b => b.variante))], wahl = Object.fromEntries(v.filter(x => x !== "Allgemein").map((x, i) => [String(i), "Allgemein und " + x]));
  const p = dialog(`<h2>Textbausteine einfügen</h2>${v.length > 1 ? Sel("vor", "Vorauswahl", wahl, "", "nur Allgemein") : ""}<div class="bwahl">${v.map(x => `<h3>${esc(x)}</h3>${S.bausteine.filter(b => b.variante === x).map(b => `<label class="wahlk"><input type="checkbox" name="b:${esc(b.id)}" data-v2="${esc(x)}"${da.has(b.id) ? " disabled" : x === "Allgemein" ? " checked" : ""}>${esc(b.titel)}${da.has(b.id) ? " <small>(schon im Bericht)</small>" : ""}</label>`).join("")}`).join("")}</div>`, [["", "Abbrechen"], ["ok", "Einfügen", "p"]]);
  const s = $("#dialog [name=vor]"); if (s) s.onchange = () => { const n = s.value === "" ? "" : wahl[s.value].slice("Allgemein und ".length); for (const c of document.querySelectorAll("#dialog [data-v2]")) if (!c.disabled) c.checked = c.dataset.v2 === "Allgemein" || c.dataset.v2 === n; };
  const r = await p; if (r.wert !== "ok") return; const neu = S.bausteine.filter(b => r.daten["b:" + b.id]); if (!neu.length) return;
  // Reihenfolge der Bausteinliste beibehalten, eigene Abschnitte bleiben vorne
  const nr = x => { const i = S.bausteine.findIndex(b => b.id === x.baustein); return x.baustein && i >= 0 ? i : -1; };
  await berichtAendern(d => { d.abschnitte.push(...neu.map(b => ({ baustein: b.id, titel: b.titel, ort: b.ort, text: b.text, pruefen: b.pruefen, geprueft: false, hinweis: b.hinweis }))); d.abschnitte.sort((x, y) => nr(x) - nr(y)); });
  melde(`${neu.length} Texte eingefügt.`);
}

// ───────── Stofflisten
let listenEntwurf = null;
function listenS() {
  const e = listenEntwurf; if (e) {
    const r = tab.stofflisteAus(entwurfZeilen(e), e.zuordnung), ok = e.zuordnung.un !== undefined && e.zuordnung.klasse !== undefined && r.eintraege.length, m = e.meta;
    return `<h1>Stoffliste importieren: ${esc(e.name)}</h1><div class="karte"><h2>Vorschrift und Gültigkeit</h2><div class="raster">${Sel("m:vorschrift", "Vorschrift", Object.fromEntries(MODI.map(x => [x, VERKEHR[x].kurz])), m.vorschrift, "bitte wählen", "data-l")}${F("m:ausgabe", "Ausgabejahr", m.ausgabe, { x: 'data-l inputmode="numeric" placeholder="z. B. 2025"' })}${F("m:von", "Gültig ab", datumDe(m.von), { x: 'data-l placeholder="TT.MM.JJJJ"' })}${F("m:bis", "Gültig bis", datumDe(m.bis), { x: 'data-l placeholder="TT.MM.JJJJ"' })}${F("m:uebergangBis", "Übergangsfrist bis (falls vorhanden)", datumDe(m.uebergangBis), { x: 'data-l placeholder="TT.MM.JJJJ"' })}</div></div>
    <div class="karte"><h2>Spalten</h2>${zuordnungS(e, tab.LISTENFELDER)}</div><div class="karte"><h2>Vorschau</h2><p>${r.eintraege.length} Einträge lesbar${r.verworfen.length ? `, <mark>${r.verworfen.length} Zeilen ohne lesbare UN-Nummer werden nicht übernommen</mark> (z. B. ${r.verworfen.slice(0, 3).map(v => `Zeile ${v.zeile}: ${esc(v.grund)}`).join("; ")})` : ""}.</p><div class="scroll"><table class="daten klein"><thead><tr><th>UN</th><th>Benennung</th><th>Klasse</th><th>Code</th><th>VG</th><th>Bef.-Kat.</th><th>Hinweis</th></tr></thead><tbody>${r.eintraege.slice(0, 8).map(z => `<tr><td>${z.un}</td><td>${esc(z.name)}</td><td>${esc(z.klasse)}</td><td>${esc(z.code)}</td><td>${z.vg}</td><td>${z.bk}</td><td>${esc(z.hinweis)}</td></tr>`).join("")}</tbody></table></div>${ok ? "" : `<div class="hin">Bitte mindestens die Spalten UN-Nummer und Klasse zuordnen.</div>`}<div class="reihe mitte"><button class="p" data-a="listeOk"${ok ? "" : " disabled"}>Stoffliste übernehmen</button><button data-a="listeAb">Abbrechen</button></div></div>`;
  }
  return `<h1>Stofflisten</h1><p>Die App bringt keine Stoffdaten mit. Sie verwendet je Vorschrift die Ausgabe, die am Beförderungsdatum galt. Die Klasse nach ADR gilt für alle Verkehrsträger.</p><div class="karte"><label class="knopf p">Stoffliste importieren (CSV oder Excel)<input type="file" data-c="stoffliste" accept=".csv,.txt,.xlsx,.xlsm" hidden></label></div>
  ${MODI.map(m => { const l = S.stofflisten.filter(x => x.vorschrift === m).sort((a, b) => b.von.localeCompare(a.von)); return `<div class="karte"><h2>${VERKEHR[m].kurz}</h2>${l.length ? `<ul class="liste">${l.map(x => `<li><span><strong>Ausgabe ${esc(x.ausgabe)}</strong>, ${x.eintraege.length.toLocaleString("de-DE")} Einträge<br><small class="leise">gültig ${datumDe(x.von)} bis ${datumDe(x.bis)}${x.uebergangBis ? `, Übergangsfrist bis ${datumDe(x.uebergangBis)}` : ""} · ${esc(x.datei)}</small></span><button class="gef" data-a="listeWeg" data-id="${x.id}">Löschen</button></li>`).join("")}</ul>` : m === "ADR" ? `<p><mark>Keine Stoffliste hinterlegt – ${NICHT_NACHSCHLAGBAR}</mark></p>` : `<p class="leise">Keine eigene Liste nötig: Die Klasse kommt aus dem ADR.</p>`}</div>`; }).join("")}`;
}
async function stofflisteGewaehlt(file) {
  const buf = await file.arrayBuffer(), bl = await tab.leseTabelle(buf, file.name); if (!bl.length) throw new Error("Die Datei enthält keine Daten.");
  listenEntwurf = { name: file.name, blaetter: bl, blatt: 0, meta: { vorschrift: MODI.find(m => new RegExp(m, "i").test(file.name)) || "", ausgabe: /(20\d\d)/.exec(file.name)?.[1] || "", von: "", bis: "", uebergangBis: "" } }; setzeKopf(listenEntwurf, tab.LISTENFELDER); await zeige(true);
}
async function listeOk() {
  const e = listenEntwurf, m = e.meta; if (!m.vorschrift || !m.ausgabe || !m.von || !m.bis) throw new Error("Bitte Vorschrift, Ausgabejahr und Gültigkeit (ab/bis) angeben."); if (m.bis < m.von || (m.uebergangBis && m.uebergangBis <= m.bis)) throw new Error("Der Gültigkeitszeitraum ist nicht schlüssig.");
  const alt = S.stofflisten.find(l => l.vorschrift === m.vorschrift && l.ausgabe === m.ausgabe), schneidet = S.stofflisten.find(l => l !== alt && l.vorschrift === m.vorschrift && l.von <= m.bis && m.von <= l.bis);
  if (schneidet) throw new Error(`Der Zeitraum überschneidet sich mit Ausgabe ${schneidet.ausgabe}. Übergangsfristen bitte im eigenen Feld eintragen.`);
  if (alt && !await frage(`${VERKEHR[m.vorschrift].kurz} ${m.ausgabe} ist schon vorhanden. Ersetzen? Bestätigte Positionen, deren Eintrag sich dadurch ändert, werden wieder offen.`, "Ersetzen")) return;
  const { eintraege } = tab.stofflisteAus(entwurfZeilen(e), e.zuordnung), l = { ...m, id: db.neueId(), datei: e.name, importiert: new Date().toISOString(), eintraege };
  await db.gemeinsam([{ store: "stofflisten", put: [l], del: alt ? [alt.id] : [] }]); S.stofflisten = [...S.stofflisten.filter(x => x !== alt), l]; listenEntwurf = null; neu(); await zeige(true); melde(`${eintraege.length} Einträge übernommen.`);
}

// ───────── Wissensdatenbank
let wSuche = "", wAnsicht = null;
function wissenS() {
  const q = wSuche.trim().toLowerCase(); let t = "";
  if (q.length > 1) { const tr = []; for (const w of S.wissen) w.texte.forEach((x, i) => { const p = x.toLowerCase().indexOf(q); if (p >= 0) tr.push([w, i + 1, x.slice(Math.max(0, p - 110), p + q.length + 170).replace(/\s*\n\s*/g, " ")]); }); t = `<p>${tr.length} Seiten mit Treffer${tr.length > 60 ? ", die ersten 60 werden angezeigt" : ""}.</p><ul class="liste">${tr.slice(0, 60).map(([w, s, x]) => `<li><span class="treffer"><strong>${esc(w.titel)}, PDF-Seite ${s}</strong><br><small>${esc(x)}</small></span><button data-a="wSeite" data-id="${w.id}" data-s="${s}">Öffnen</button></li>`).join("")}</ul>`; }
  return `<h1>Wissensdatenbank</h1><p>Regelwerke und Unterlagen als PDF, mit Volltextsuche. Die Dateien bleiben auf diesem Gerät.</p><div class="karte"><div class="reihe mitte"><label class="knopf p">PDF hinzufügen<input type="file" data-c="wissen" accept="application/pdf" multiple hidden></label><span id="wfort"></span></div><label class="f">Suchen<input type="search" data-c="wsuche" value="${esc(wSuche)}" placeholder="z. B. 1.8.3.6"></label></div><div id="wpdf"></div>${t ? `<div class="karte">${t}</div>` : ""}
  <div class="karte"><h2>Dokumente</h2>${S.wissen.length ? `<ul class="liste">${[...S.wissen].sort((a, b) => a.titel.localeCompare(b.titel, "de")).map(w => `<li><span><strong>${esc(w.titel)}</strong><br><small class="leise">${w.texte.length} Seiten${w.texte.some(x => x.trim()) ? "" : " · kein durchsuchbarer Text"}</small></span><button data-a="wSeite" data-id="${w.id}" data-s="1">Öffnen</button><button class="gef" data-a="wWeg" data-id="${w.id}">Löschen</button></li>`).join("")}</ul>` : "<p>Noch keine Dokumente.</p>"}</div>`;
}
async function wissenDazu(files) {
  for (const f of files) { const st = $("#wfort"); if (st) st.textContent = `${f.name} wird gelesen …`; const daten = await f.arrayBuffer(), texte = await ki.pdfTexte(daten), id = db.neueId(), w = { id, titel: f.name.replace(/\.pdf$/i, "").replace(/_/g, " "), texte }; await db.gemeinsam([{ store: "wissen", put: [w] }, { store: "dateien", put: [{ id, typ: "application/pdf", daten }] }]); S.wissen.push(w); }
  await zeige();
}
async function wSeite(id, s) { const w = S.wissen.find(x => x.id === id), d = await db.hole("dateien", id); ansicht = { ...ansicht, id: "w", seite: s }; wAnsicht = () => pdfSeite($("#wpdf"), d, n => `<div class="reihe mitte"><strong>${esc(w.titel)}</strong><button data-a="blaettern" data-r="-1">‹</button><span>Seite ${ansicht.seite} von ${n}</span><button data-a="blaettern" data-r="1">›</button><button data-a="zoom">${ansicht.gross ? "Ganze Breite" : "Vergrößern"}</button></div>`, id); $("#wpdf").className = "original"; await wAnsicht(); $("#wpdf").scrollIntoView({ block: "start" }); }

// ───────── Einstellungen
async function einstellungenS() {
  const g = await db.hole("geheim", "api"), gr = await navigator.storage?.estimate?.().catch(() => null);
  return `<h1>Einstellungen</h1><div class="karte"><h2>Sicherung</h2><p>Die Sicherung enthält alle Kunden, Belege, Positionen, Stofflisten, Berichte, Briefköpfe und die Wissensdatenbank. Der API-Schlüssel ist nie enthalten.</p><p class="leise klein">Letzte Sicherung: ${S.einst.letzteSicherung ? new Date(S.einst.letzteSicherung).toLocaleString("de-DE") : "noch keine"}${gr?.usage ? ` · belegter Speicher: ${Math.round(gr.usage / 1e6)} MB` : ""}</p><div class="reihe mitte"><button class="p" data-a="sichern">Sicherung erstellen</button><label class="knopf">Sicherung einspielen<input type="file" data-c="einspielen" accept=".json,application/json" hidden></label><button class="gef" data-a="allesWeg">Alle Daten löschen</button></div></div>
  <div class="karte"><h2>Briefköpfe und Gefahrgutbeauftragter</h2>${S.profile.length ? `<ul class="liste">${S.profile.map(p => `<li><span><strong>${esc(p.name)}</strong><br><small class="leise">${esc([p.gbName, p.firma, p.ort].filter(Boolean).join(", "))}</small></span>${p.kopfBild ? `<img src="${p.kopfBild}" alt="" style="max-height:44px;max-width:180px">` : ""}<button data-a="profilEdit" data-id="${p.id}">Bearbeiten</button><button class="gef" data-a="profilWeg" data-id="${p.id}">Löschen</button></li>`).join("")}</ul>` : "<p>Noch kein Briefkopf angelegt.</p>"}<button data-a="profilNeu">Briefkopf anlegen</button></div>
  <div class="karte"><h2>KI-Auslesung (Anthropic-API)</h2><p>${g?.schluessel ? `Ein Schlüssel ist hinterlegt (endet auf …${esc(g.schluessel.slice(-4))}).` : "<mark>Kein Schlüssel hinterlegt.</mark>"} Er wird nur auf diesem Gerät gespeichert und nur an api.anthropic.com gesendet.</p><div class="reihe"><label class="f">API-Schlüssel<input type="password" id="schluessel" autocomplete="off" placeholder="sk-ant-…"></label><button data-a="keyOk">Speichern</button>${g?.schluessel ? `<button class="gef" data-a="keyWeg">Schlüssel löschen</button>` : ""}</div><div class="reihe"><label class="f">Modell<select data-c="modell">${opt(ki.MODELLE, S.einst.modell || "claude-opus-5-6")}</select></label></div><p class="klein leise">Schlüssel erstellen: console.anthropic.com, Bereich „API Keys“. Setzen Sie dort ein Ausgabenlimit.</p></div>
  <p class="leise klein">Version ${APP_VERSION}</p>`;
}
async function profilDialog(p) {
  const r = await dialog(`<h2>Briefkopf</h2><div class="raster">${F("name", "Bezeichnung in der App", p.name || "", { x: "required" })}${F("gbName", "Name des Gefahrgutbeauftragten", p.gbName || "")}${F("firma", "Firma", p.firma || "")}${F("strasse", "Straße", p.strasse || "")}${F("ort", "PLZ und Ort", p.ort || "")}${Sel("kopfModus", "Kopfbild", { logo: "Logo oben rechts", breit: "über die ganze Seitenbreite" }, p.kopfModus || "logo")}</div><label class="f" style="margin-top:12px">Kopfbild (PNG oder JPG)${p.kopfBild ? " – vorhanden, nur zum Ersetzen wählen" : ""}<input type="file" name="bild" accept="image/png,image/jpeg"></label>${p.kopfBild ? `<label class="wahlk"><input type="checkbox" name="bildWeg">Kopfbild entfernen</label>` : ""}<h3>Fußzeile (bis zu vier Spalten)</h3><div class="raster">${[0, 1, 2, 3].map(i => `<label class="f">Spalte ${i + 1}<textarea name="fuss${i}" style="min-height:90px">${esc(p.fuss?.[i] || "")}</textarea></label>`).join("")}</div>`, [["", "Abbrechen"], ["ok", "Speichern", "p"]]);
  if (r.wert !== "ok") return; const d = r.daten; let bild = d.bildWeg ? "" : p.kopfBild || "";
  if (d.bild?.size) { if (!/^image\/(png|jpeg)$/.test(d.bild.type)) throw new Error("Bitte ein PNG- oder JPG-Bild wählen."); bild = await new Promise((ok, n) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => n(f.error); f.readAsDataURL(d.bild); }); }
  const n = { id: p.id || db.neueId(), name: d.name.trim(), gbName: d.gbName.trim(), firma: d.firma.trim(), strasse: d.strasse.trim(), ort: d.ort.trim(), kopfModus: d.kopfModus, kopfBild: bild, fuss: [0, 1, 2, 3].map(i => d["fuss" + i].trim()) };
  await db.speichere("profile", n); S.profile = [...S.profile.filter(x => x.id !== n.id), n]; await zeige();
}
async function sichern() {
  melde("Sicherung wird erstellt …"); const zeit = new Date(); S.einst = { ...S.einst, letzteSicherung: zeit.toISOString() }; await db.speichere("einstellungen", S.einst);
  const b = await db.sichern(), name = `Gefahrgut-Jahresbericht_Sicherung_${zeit.toISOString().slice(0, 10)}.json`, f = new File([b], name, { type: "application/json" });
  if (/iPhone|iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))) if (navigator.canShare?.({ files: [f] })) try { await navigator.share({ files: [f] }); return zeige(); } catch (e) { if (e.name === "AbortError") return zeige(); }
  herunterladen(b, name); await zeige();
}
async function einspielen(file) {
  const j = db.pruefeSicherung(await file.text()), n = j.stores;
  if (!await frage(`Sicherung vom ${new Date(j.erstellt).toLocaleString("de-DE")}: ${n.kunden.length} Kunden, ${n.positionen.length} Positionen, ${n.stofflisten.length} Stofflisten. Alle jetzigen Daten auf diesem Gerät werden dadurch ersetzt.`, "Ersetzen und einspielen", true)) return;
  await db.wiederherstellen(j); S.kundeId = ""; S.wahl.clear(); ansicht = { id: "", seite: 1 }; await ladeAlles(); await zeige(true); melde("Sicherung eingespielt.");
}

// ───────── Aktionen
const pos = id => S.positionen.find(p => p.id === id), erg = id => aw().alle.find(x => x.p.id === id)?.e;
const A = {
  kundeNeu: () => kundeDialog({}), kundeEdit: d => kundeDialog(S.kunden.find(k => k.id === d.id)),
  kundeWeg: async d => { const k = kunde(), p = S.positionen.filter(x => x.kundeId === d.id), b = S.belege.filter(x => x.kundeId === d.id), r = S.berichte.filter(x => x.id.startsWith(d.id + ":")); if (!await frage(`„${k.name}“ mit allen Geschäftsjahren, ${b.length} Belegen, ${p.length} Positionen und ${r.length} Berichten endgültig löschen?`, "Endgültig löschen", true)) return; await db.gemeinsam([{ store: "kunden", del: [d.id] }, { store: "positionen", del: p.map(x => x.id) }, { store: "belege", del: b.map(x => x.id) }, { store: "dateien", del: b.map(x => x.id) }, { store: "berichte", del: r.map(x => x.id) }]); S.kundeId = ""; await ladeAlles(); await zeige(true); },
  entwurfAb: () => { S.entwurf = null; return zeige(true); },
  entwurfOk: async () => { const n = await entwurfSpeichern(S.entwurf); S.entwurf = null; S.filter = "offen"; if (!aw().offen.length) S.filter = "alle"; melde(`${n} Positionen übernommen.`); location.hash = "pruefen"; },
  kiStatt: async () => { const f = S.entwurf.file; S.entwurf = null; await zeige(true); await kiStart([f]); },
  kiRest: async () => { const f = S.kiDateien || []; S.kiDateien = []; await kiStart(f); },
  belegWeg: async d => { const b = S.belege.find(x => x.id === d.id), p = S.positionen.filter(x => x.quelle?.belegId === d.id); if (!await frage(`„${b.name}“ und die zugehörigen ${p.length} Positionen löschen?`, "Löschen", true)) return; await db.gemeinsam([{ store: "belege", del: [d.id] }, { store: "dateien", del: [d.id] }, { store: "positionen", del: p.map(x => x.id) }]); S.belege = S.belege.filter(x => x !== b); S.positionen = S.positionen.filter(x => !p.includes(x)); neu(); await zeige(); },
  posNeu, posAuf: d => { location.hash = "pruefen/" + d.id; }, gehe: d => { location.hash = "pruefen/" + d.id; }, mehr: () => { S.menge += 150; return zeige(); },
  posOk: async d => { const v = sichtbar().map(x => x.p.id), i = v.indexOf(d.id), p = pos(d.id), n = structuredClone(p); bestaetige(n, erg(d.id), $('[name="notiz"]')?.value.trim() || ""); await speichern("positionen", n); Object.assign(p, n); neu(); const w = i >= 0 ? v[i + 1] : ""; if (S.filter === "offen" && w) location.hash = "pruefen/" + w; else await zeige(); melde(`Position ${p.lfd} bestätigt.`); },
  posAuf2: async d => { const p = pos(d.id); p.bestaetigung = null; await speichern("positionen", p); await zeige(); },
  posWeg: async d => { if (!await frage(`Position ${pos(d.id).lfd} löschen?`, "Löschen", true)) return; await loeschePos([d.id]); location.hash = "pruefen"; },
  posKopie: async d => { lfdN = null; const p = { ...structuredClone(pos(d.id)), id: db.neueId(), lfd: naechste(), bestaetigung: null }; await speichern("positionen", p); S.positionen.push(p); neu(); location.hash = "pruefen/" + p.id; },
  zusammen: async d => { const p = pos(d.id), z = aw().alle.find(x => x.p.lfd === aw().duplikate.get(d.id)).p; if (!await frage(`Position ${p.lfd} löschen und ihre Verkehrsträger (${p.verkehr.map(m => VERKEHR[m].kurz).join(", ")}) bei Position ${z.lfd} ergänzen?`, "Zusammenführen")) return; const n = { ...z, verkehr: MODI.filter(m => z.verkehr.includes(m) || p.verkehr.includes(m)), stoff: { ...p.stoff, ...z.stoff } }; await db.gemeinsam([{ store: "positionen", put: [n], del: [p.id] }]); Object.assign(z, n); S.positionen = S.positionen.filter(x => x !== p); neu(); location.hash = "pruefen/" + z.id; },
  gleiche: async d => { const p = pos(d.id), s = erg(d.id).stoffe[d.m], w = { listeId: s.liste.id, nr: s.eintrag.nr }, z = aw().alle.filter(x => x.p !== p && x.p.un === p.un && x.p.vg === p.vg && (d.m === "ADR" || x.p.verkehr.includes(d.m)) && x.e.stoffe[d.m].liste?.id === s.liste.id && !x.e.stoffe[d.m].eintrag).map(x => x.p); if (!z.length) return melde("Keine weiteren Positionen mit gleicher UN-Nummer und offener Auswahl."); if (!await frage(`Diesen Eintrag (${s.eintrag.name.slice(0, 90)}) bei ${z.length} weiteren Positionen mit UN ${p.un} übernehmen?`, "Übernehmen")) return; const n = z.map(x => ({ ...x, stoff: { ...x.stoff, [d.m]: w } })); await speichern("positionen", ...n); z.forEach((x, i) => Object.assign(x, n[i])); neu(); await zeige(); },
  fuellen: async d => {
    const w = Object.fromEntries([...[...document.querySelectorAll(".fuell")].find(x => x.dataset.beleg === d.id).querySelectorAll("[data-fuell]")].map(x => [x.name, x.value]).filter(x => x[1])); if (!Object.keys(w).length) return melde("Bitte mindestens eine Angabe wählen.", true);
    const z = aw().offen.map(x => x.p).filter(p => (p.quelle?.belegId || "") === d.id && Object.keys(w).some(f => leerFeld(p, f))), vor = aw().ok.length;
    const n = z.map(p => { const c = structuredClone(p); for (const [f, x] of Object.entries(w)) if (leerFeld(p, f)) { setzeFeld(c, f, f === "verkehr" ? x.split(",") : x); c.herkunft[f] = "Eingabe für die ganze Datei"; } return c; });
    await speichern("positionen", ...n); z.forEach((p, i) => Object.assign(p, n[i])); neu(); await zeige(); melde(`${aw().ok.length - vor} Positionen automatisch geprüft, ${aw().offen.length} bleiben offen.`);
  },
  sammelOk: async () => { const v = sichtbar().filter(x => S.wahl.has(x.p.id) && x.e.status === "offen"), gut = v.filter(x => !x.e.hart); if (!gut.length) return melde("Bei den ausgewählten Positionen fehlen noch Pflichtangaben.", true); const gr = {}; gut.forEach(x => x.e.gruende.forEach(g => { gr[g.text] = (gr[g.text] || 0) + 1; })); const r = await dialog(`<h2>${gut.length} Positionen bestätigen</h2><p>Damit bestätigen Sie, dass Sie diese Hinweise geprüft haben:</p><ul>${Object.entries(gr).slice(0, 15).map(([t, n]) => `<li>${n} × ${esc(t)}</li>`).join("")}</ul>${v.length > gut.length ? `<p>${v.length - gut.length} Positionen bleiben offen, weil Pflichtangaben fehlen.</p>` : ""}${F("notiz", "Nachweis oder Notiz (freiwillig)", "")}`, [["", "Abbrechen"], ["ok", "Geprüft und bestätigt", "p"]]); if (r.wert !== "ok") return; const n = gut.map(x => { const p = structuredClone(x.p); bestaetige(p, x.e, r.daten.notiz.trim()); return p; }); await speichern("positionen", ...n); gut.forEach((x, i) => Object.assign(x.p, n[i])); S.wahl.clear(); neu(); await zeige(); },
  sammelWeg: async () => { const ids = sichtbar().filter(x => S.wahl.has(x.p.id)).map(x => x.p.id); if (!await frage(`${ids.length} Positionen löschen?`, "Löschen", true)) return; await loeschePos(ids); await zeige(); },
  sammelSetzen: async () => {
    const z = sichtbar().filter(x => S.wahl.has(x.p.id)).map(x => x.p), r = await dialog(`<h2>Angabe bei ${z.length} Positionen setzen</h2><p class="klein leise">Leere Felder bleiben unverändert. Vorhandene Werte werden überschrieben. Weicht eine gesetzte Klasse von der Stoffliste ab, bleibt die Position offen. „Versendet inklusive empfangen“: Die Menge zählt als versendet und als empfangen, in der Gesamtmenge also zweimal.</p><div class="raster">${Sel("klasse", "Klasse", Object.fromEntries(KLASSENLISTE.map(k => ["kl" + k, `${k} – ${KLASSEN[k]}`])), "", "unverändert")}${Sel("richtung", "Richtung", RICHTUNGEN, "", "unverändert")}${Sel("mengenart", "Mengenart", MENGENARTEN, "", "unverändert")}${Sel("art", "Beförderungsart", ARTEN, "", "unverändert")}${Sel("verkehr", "Verkehrsträger", { ...Object.fromEntries(MODI.map(m => [m, VERKEHR[m].name])), "ADR,IMDG": "Straße und See", "ADR,IATA": "Straße und Luft" }, "", "unverändert")}${Sel("einheit", "Einheit", Object.fromEntries(Object.keys(EINHEITEN).map(k => [k, k])), "", "unverändert")}${F("dichte", "Dichte in kg/l (nur belegt)", "")}${F("befoerderungseinheit", "Beförderungseinheit", "")}</div>`, [["", "Abbrechen"], ["ok", "Setzen", "p"]]); if (r.wert !== "ok") return; const ids = new Set(z.map(p => p.id));
    if (r.daten.klasse) r.daten.klasse = r.daten.klasse.slice(2); // „kl“ hält im Auswahlfeld die Reihenfolge des ADR
    const n = z.map(p => { const c = structuredClone(p); for (const [f, w] of Object.entries(r.daten)) if (w.trim()) if (!setzeFeld(c, f, f === "verkehr" ? w.split(",") : w)) throw new Error("Eingabe nicht lesbar: " + w); return c; }); await speichern("positionen", ...n); z.forEach((p, i) => Object.assign(p, n[i])); neu(); await zeige();
    const e = aw().alle.filter(x => ids.has(x.p.id)), ab = r.daten.klasse ? e.filter(x => x.e.gruende.some(g => g.code.startsWith("klasse_abweichend"))).length : 0;
    melde(`Angaben bei ${z.length} Positionen gesetzt, davon noch offen: ${e.filter(x => x.e.status === "offen").length}.${ab ? ` Bei ${ab} weicht die Klasse von der Stoffliste ab.` : ""}`, ab > 0); },
  als1136: async d => { const z = d.ids.split(",").map(pos); if (!await frage(`${z.length} Positionen als nach 1.1.3.6 ADR befördert zuordnen? Sie zählen dann nur noch in Abschnitt C.`, "Bestätigen")) return; const n = z.map(p => ({ ...p, art: "1136", herkunft: { ...p.herkunft, art: "Eingabe (Punkteberechnung bestätigt)" } })); await speichern("positionen", ...n); z.forEach((p, i) => Object.assign(p, n[i])); neu(); await zeige(); },
  blaettern: d => { ansicht.seite += +d.r; return seite()[0] === "wissen" ? wAnsicht() : original(pos(seite()[1])); }, zoom: () => { ansicht.gross = !ansicht.gross; return seite()[0] === "wissen" ? wAnsicht() : original(pos(seite()[1])); },
  png: async d => { const x = diag[d.i], a = aw(); herunterladen(await alsPng(x), dateiname(`${a.kunde.name}_${a.gj.name.replace("/", "-")}_${x.id}.png`)); },
  bausteineRein, texteOk: () => berichtAendern(d => { for (const x of d.abschnitte) if (x.pruefen) x.geprueft = true; }),
  bsNeu: () => bausteinDialog({}), bsEdit: d => bausteinDialog(S.bausteine.find(b => b.id === d.id)), bsWeg: async d => { const b = S.bausteine.find(x => x.id === d.id); if (await frage(`Textbaustein „${b.titel}“ löschen? Bereits eingefügte Texte in Berichten bleiben erhalten.`, "Löschen", true)) await bausteineSpeichern(S.bausteine.filter(x => x !== b)); },
  bsExport: () => herunterladen(new Blob([bau.schreibe(S.bausteine)], { type: "application/json" }), "Gefahrgut-Textbausteine.json"),
  diagrammeAlle: () => diagrammWahl(() => []), diagrammeKeine: () => diagrammWahl(() => alleDiagramme(aw(), jahre()).filter(x => !x.leer).map(x => x.id)),
  export: d => exportiere(d.t), unfallNeu: () => berichtAendern(d => d.unfaelle.liste.push({ datum: "", art: "", text: "" })), unfallWeg: x => berichtAendern(d => d.unfaelle.liste.splice(+x.i, 1)), abschnittNeu: () => berichtAendern(d => d.abschnitte.push({ titel: "", text: "" })), abschnittWeg: x => berichtAendern(d => d.abschnitte.splice(+x.i, 1)),
  vorjahr: async () => { const v = S.berichte.find(b => b.id === S.kundeId + ":" + (S.jahr - 1)), d = bericht(); if ((d.sonstiges.trim() || d.abschnitte.length) && !await frage("Vorhandene Texte in Abschnitt 5 durch die Texte des Vorjahres ersetzen?", "Ersetzen")) return; await berichtAendern(x => { x.sonstiges = v.sonstiges; x.abschnitte = structuredClone(v.abschnitte).map(b => b.pruefen ? { ...b, geprueft: false } : b); x.ort ||= v.ort; }); },
  listeOk, listeAb: () => { listenEntwurf = null; return zeige(true); }, listeWeg: async d => { const l = S.stofflisten.find(x => x.id === d.id); if (!await frage(`${VERKEHR[l.vorschrift].kurz} ${l.ausgabe} löschen? Betroffene Positionen werden wieder offen.`, "Löschen", true)) return; await db.loesche("stofflisten", d.id); S.stofflisten = S.stofflisten.filter(x => x !== l); neu(); await zeige(); },
  wSeite: d => wSeite(d.id, +d.s), wWeg: async d => { if (!await frage(`„${S.wissen.find(w => w.id === d.id).titel}“ löschen?`, "Löschen", true)) return; await db.gemeinsam([{ store: "wissen", del: [d.id] }, { store: "dateien", del: [d.id] }]); S.wissen = S.wissen.filter(w => w.id !== d.id); await zeige(); },
  profilNeu: () => profilDialog({}), profilEdit: d => profilDialog(S.profile.find(p => p.id === d.id)), profilWeg: async d => { if (!await frage("Briefkopf löschen?", "Löschen", true)) return; await db.loesche("profile", d.id); S.profile = S.profile.filter(p => p.id !== d.id); await zeige(); },
  sichern, allesWeg: async () => { if (!await frage("Wirklich alle Daten auf diesem Gerät löschen, einschließlich API-Schlüssel? Ohne Sicherung sind sie verloren.", "Alles löschen", true)) return; await db.allesLoeschen(true); S.kundeId = ""; S.wahl.clear(); await ladeAlles(); await zeige(true); },
  keyOk: async () => { const v = $("#schluessel").value.trim(); if (!/^sk-ant-/.test(v)) throw new Error("Ein Anthropic-Schlüssel beginnt mit „sk-ant-“."); await db.speichere("geheim", { ...(await db.hole("geheim", "api")), id: "api", schluessel: v }); await zeige(); melde("Schlüssel auf diesem Gerät gespeichert."); }, keyWeg: async () => { await db.loesche("geheim", "api"); await zeige(); }
};
const C = {
  kunde: async e => { S.kundeId = e.value; S.wahl.clear(); neu(); await merkeWahl(); await zeige(); }, jahr: async e => { S.jahr = +e.value; S.wahl.clear(); neu(); await merkeWahl(); await zeige(); },
  bausteine: e => bausteineLesen(e.files[0]),
  kreuz: e => berichtAendern(d => { const x = d.abschnitte[+e.dataset.i]; x.text = bau.umschalten(x.text, +e.dataset.k); }), textOk: e => berichtAendern(d => { d.abschnitte[+e.dataset.i].geprueft = e.checked; }),
  diagramm: e => diagrammWahl(o => e.checked ? o.filter(x => x !== e.value) : [...o, e.value]),
  tabelle: e => tabelleGewaehlt(e.files[0]), pdfDateien: e => pdfGewaehlt([...e.files]), kiDateien: e => kiStart([...e.files]), stoffliste: e => stofflisteGewaehlt(e.files[0]), wissen: e => wissenDazu([...e.files]), einspielen: e => einspielen(e.files[0]),
  filter: e => { S.filter = e.value; S.menge = 150; S.wahl.clear(); return zeige(); }, suche: e => { S.suche = e.value; return zeige(); }, wsuche: e => { wSuche = e.value; return zeige(); },
  wahl: e => { e.checked ? S.wahl.add(e.dataset.id) : S.wahl.delete(e.dataset.id); return zeige(); }, alleWahl: e => { S.wahl = new Set(e.checked ? sichtbar().map(x => x.p.id) : []); return zeige(); },
  profil: async e => { const k = { ...kunde(), profilId: e.value }; await speichern("kunden", k); S.kunden = S.kunden.map(x => x.id === k.id ? k : x); neu(); await zeige(); }, modell: async e => { S.einst = { ...S.einst, modell: e.value }; await db.speichere("einstellungen", S.einst); }
};
document.addEventListener("click", async ev => {
  const el = ev.target.closest("[data-a]"); if (!el || el.disabled || ev.target.closest("dialog")) return; if (el.tagName === "TR" && ev.target.closest("input,a,button")) return;
  ev.preventDefault(); if (el.tagName === "BUTTON") el.disabled = true; try { await A[el.dataset.a](el.dataset); } catch (e) { fehler(e); } finally { if (el.isConnected && el.tagName === "BUTTON") el.disabled = false; }
});
document.addEventListener("change", async ev => {
  const el = ev.target, d = el.dataset; if (el.closest("dialog")) return;
  try {
    if (d.c) { await C[d.c](el); if (el.type === "file") el.value = ""; }
    else if ("v" in d) { S.vorgabe = { ...S.vorgabe, [el.name]: el.name === "verkehr" ? [...document.querySelectorAll('[data-v][name="verkehr"]:checked')].map(x => x.value) : el.value }; if (S.entwurf) await zeige(); }
    else if ("e" in d) { const e = S.entwurf || listenEntwurf, fe = S.entwurf && seite()[0] === "import" ? tab.FELDER : tab.LISTENFELDER, ziel = seite()[0] === "listen" ? listenEntwurf : S.entwurf; if (el.name === "blatt") { ziel.blatt = +el.value; setzeKopf(ziel, fe); } else if (el.name === "kopf") setzeKopf(ziel, fe, +el.value); else if (el.name === "format") ziel.format = el.value; else { const f = el.name.slice(2); if (el.value === "") delete ziel.zuordnung[f]; else ziel.zuordnung[f] = +el.value; } await zeige(); }
    else if ("l" in d) { const f = el.name.slice(2); let w = el.value.trim(); if (["von", "bis", "uebergangBis"].includes(f) && w && !(w = parseDatum(w))) throw new Error("Bitte das Datum als TT.MM.JJJJ eingeben."); listenEntwurf.meta[f] = w; }
    else if ("b" in d) await berichtFeld(el);
    else if ("p" in d) { const alt = pos(el.closest("[data-pos]").dataset.pos), p = structuredClone(alt); if (!setzeFeld(p, el.name, el.name === "verkehr" ? [...document.querySelectorAll('[data-p][name="verkehr"]:checked')].map(x => x.value) : el.value)) { el.setAttribute("aria-invalid", "true"); throw new Error(`„${el.value}“ ist nicht lesbar. Zahlen bitte als 1.234,567 und Datum als TT.MM.JJJJ eingeben.`); } await speichern("positionen", p); Object.assign(alt, p); neu(); await neuZeichnen(el.name); }
    else if ("s" in d) { const [art, m] = el.name.split(":"), alt = pos(seite()[1]), p = structuredClone(alt); p.stoff = { ...p.stoff, [m]: art === "ausgabe" ? { listeId: el.value } : { listeId: erg(p.id).stoffe[m].liste.id, nr: +el.value } }; await speichern("positionen", p); Object.assign(alt, p); neu(); await neuZeichnen(el.name); }
  } catch (e) { fehler(e); if (d.c && el.type === "file") el.value = ""; }
});
async function neuZeichnen() { // Fokus nach dem Neuaufbau erhalten; Originalbeleg nicht flackern lassen
  await new Promise(r => setTimeout(r)); const n = document.activeElement?.name, w = document.activeElement?.value, y = scrollY, alt = $("#original"); const [, id] = seite();
  geruest(); const h = position(id), t = document.createElement("div"); t.innerHTML = h; const o = t.querySelector("#original"); if (o && alt) o.replaceWith(alt); $("#inhalt").replaceChildren(...t.childNodes); scrollTo(0, y);
  if (n) [...document.getElementsByName(n)].find((e, i, l) => l.length === 1 || e.value === w)?.focus({ preventScroll: true });
}

ladeAlles().then(() => zeige()).catch(e => { $("#inhalt").innerHTML = `<h1>Daten können nicht geladen werden</h1><p>${esc(e.message)}</p><p>Im privaten Modus des Browsers steht der lokale Speicher möglicherweise nicht zur Verfügung.</p>`; });
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(e => console.warn("Offline-Speicher nicht verfügbar", e));
