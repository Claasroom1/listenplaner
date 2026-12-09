/* Wahlplaner – Gruppen planen (Leseabend, Projekttage, WPK-Wahlen …). Bedienoberfläche.
   Die App ist neutral: Namen, Angebote und Runden kommen nur aus den geladenen Dateien.
   Gespeichert wird lokal im Browser (localStorage) und auf Wunsch als Projektdatei (.json).
   Intern heißen Angebote weiterhin "buch" und Leitungen "leser" (alte Projektdateien bleiben lesbar). */
(function () {
  'use strict';
  const SPEICHER = 'wahlplaner.projekt';
  const SPEICHER_ZUORDNUNG = 'wahlplaner.zuordnungen'; // nur Spaltenköpfe → Rollen, nie Daten
  const SPEICHER_VORLAGE = 'wahlplaner.vorlage';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const de = (a, b) => String(a).localeCompare(String(b), 'de', { numeric: true, sensitivity: 'base' });

  /* ================= Vorlagen & Begriffe ================= */
  const VORLAGEN = {
    leseabend: { titel: 'Leseabend', icon: '📚', angebot: 'Buch', angebote: 'Bücher', genus: 'n', leitung: 'Vorlesende:r', leitungen: 'Vorlesende', leitungenDat: 'Vorlesenden', runde: 'Runde', runden: 'Runden', kopie: 'Kopie' },
    projekttage: { titel: 'Projekttage', icon: '🧩', angebot: 'Projekt', angebote: 'Projekte', genus: 'n', leitung: 'Projektleitung', leitungen: 'Projektleitungen', leitungenDat: 'Projektleitungen', runde: 'Tag', runden: 'Tage', kopie: 'Parallelgruppe' },
    wpk: { titel: 'WPK-Wahl', icon: '🎓', angebot: 'Kurs', angebote: 'Kurse', genus: 'm', leitung: 'Lehrkraft', leitungen: 'Lehrkräfte', leitungenDat: 'Lehrkräften', runde: 'Halbjahr', runden: 'Halbjahre', kopie: 'Parallelkurs' },
    eigene: { titel: 'Wahl', icon: '🗳️', angebot: 'Angebot', angebote: 'Angebote', genus: 'n', leitung: 'Leitung', leitungen: 'Leitungen', leitungenDat: 'Leitungen', runde: 'Runde', runden: 'Runden', kopie: 'Parallelgruppe' }
  };
  const VORLAGE_NAMEN = { leseabend: 'Leseabend', projekttage: 'Projekttage', wpk: 'WPK-Wahl', eigene: 'Eigene Begriffe' };
  const GENUS = {
    n: { der: 'das', einen: 'ein', eigenes: 'eigenes', dasselbe: 'dasselbe', welchem: 'welchem' },
    m: { der: 'der', einen: 'einen', eigenes: 'eigenen', dasselbe: 'denselben', welchem: 'welchem' },
    f: { der: 'die', einen: 'eine', eigenes: 'eigene', dasselbe: 'dieselbe', welchem: 'welcher' }
  };
  const BG = () => S.begriffe;
  const LA = () => S.vorlage === 'leseabend';
  const ar = k => (GENUS[BG().genus] || GENUS.n)[k];
  const gross = t => t.charAt(0).toUpperCase() + t.slice(1);
  const lk = () => LA() ? 'Lesekraft' : BG().leitung;            // Leitung im Fließtext
  const txtFrei = () => LA() ? 'liest nicht' : 'keine Gruppe';
  const ORDINAL = ['Erst', 'Zweit', 'Dritt', 'Viert', 'Fünft', 'Sechst', 'Siebt', 'Acht', 'Neunt', 'Zehnt'];
  const wunschName = k => k <= 10 ? ORDINAL[k - 1] + 'wunsch' : k + '. Wunsch';
  function vorlageMerken() { try { localStorage.setItem(SPEICHER_VORLAGE, JSON.stringify({ vorlage: S.vorlage, begriffe: S.begriffe })); } catch (e) { /* egal */ } }
  function gemerkteVorlage() {
    try { const v = JSON.parse(localStorage.getItem(SPEICHER_VORLAGE) || 'null'); if (v && VORLAGEN[v.vorlage]) return v; } catch (e) { /* egal */ }
    return { vorlage: 'leseabend', begriffe: Object.assign({}, VORLAGEN.leseabend) };
  }

  /* ================= Zustand ================= */
  function leeresProjekt(vl) {
    vl = vl || gemerkteVorlage();
    const begriffe = Object.assign({}, VORLAGEN[vl.vorlage], vl.begriffe || {});
    return {
      version: 2, vorlage: vl.vorlage, begriffe, titel: begriffe.titel, runden: [], buecher: {}, buchReihe: [], leser: [], schueler: [], fix: {}, nW: 0,
      einst: { max: 15, min: 4, seed: neuerWurf(), punkte: [0, 1, 3], notloesung: 10, alleRunden: true, regeln: { keinDoppelt: true, kopien: true, aufloesen: true, notplatz: true }, mischen: { art: 'aus', staerke: 'leicht' }, freunde: 'leicht' },
      plan: null, veraltet: false
    };
  }
  // ältere Projektdateien (Leseabend-App) und Browser-Stände ergänzen
  function ergaenzen(d) {
    const leer = leeresProjekt({ vorlage: d.vorlage || 'leseabend', begriffe: d.begriffe });
    const P = Object.assign(leer, d);
    P.vorlage = VORLAGEN[P.vorlage] ? P.vorlage : 'leseabend';
    P.begriffe = Object.assign({}, VORLAGEN[P.vorlage], d.begriffe || {});
    P.einst = Object.assign({}, leer.einst, d.einst || {});
    P.einst.regeln = Object.assign({ keinDoppelt: true, kopien: true, aufloesen: true, notplatz: true }, (d.einst && d.einst.regeln) || {});
    P.einst.mischen = Object.assign({ art: 'aus', staerke: 'leicht' }, (d.einst && d.einst.mischen) || {});
    P.fix = P.fix || {}; P.buecher = P.buecher || {}; P.buchReihe = P.buchReihe || []; P.leser = P.leser || [];
    P.leser.forEach(L => { L.modus = L.modus || {}; });
    P.schueler.forEach(s => { s.wuensche = s.wuensche || {}; s.herkunft = s.herkunft || {}; s.teilnahme = s.teilnahme || {}; });
    let lang = 0; P.schueler.forEach(s => Object.values(s.wuensche).forEach(w => { lang = Math.max(lang, (w || []).length); }));
    P.nW = Math.max(d.nW || (d.version >= 2 ? 1 : 3), lang, 1);
    punkteAnpassen(P);
    return P;
  }
  function neuerWurf() { return Math.floor(Math.random() * 9000) + 1000; }
  // Die App startet immer leer. Ein zuletzt bearbeitetes Projekt wird nur auf Klick fortgesetzt.
  let S = leeresProjekt();
  function letztesProjekt() {
    try { const t = localStorage.getItem(SPEICHER); if (!t) return null; const d = JSON.parse(t); return d && Array.isArray(d.schueler) && d.schueler.length ? d : null; } catch (e) { return null; }
  }
  let speicherTimer;
  function speichern() { clearTimeout(speicherTimer); speicherTimer = setTimeout(() => { try { localStorage.setItem(SPEICHER, JSON.stringify(S)); } catch (e) { toast('Speichern im Browser nicht möglich – bitte „Projekt sichern“ nutzen.'); } }, 200); }
  function geaendert(planBetroffen) { if (planBetroffen && S.plan) S.veraltet = true; speichern(); }
  const nW = () => Math.max(1, S.nW || 1);
  // Punkte je Wunschrang auf die Zahl der Wünsche erweitern (0, 1, 3, 6, 10, 15 …), Notlösung darüber
  function punkteAnpassen(P) {
    P = P || S;
    const p = (P.einst.punkte || []).filter(x => typeof x === 'number' && x >= 0);
    if (!p.length) p.push(0);
    while (p.length < Math.max(1, P.nW || 1)) p.push(p[p.length - 1] + p.length);
    P.einst.punkte = p;
    const hoechst = p[Math.max(1, P.nW || 1) - 1];
    if (!(P.einst.notloesung > hoechst)) P.einst.notloesung = hoechst + 5;
  }

  /* ================= Hilfen ================= */
  const runde = id => S.runden.find(r => r.id === id);
  const buch = id => S.buecher[id] || { id, nr: '', titel: id || '–' };
  const buchKurz = id => { const b = buch(id); return (b.nr !== '' ? b.nr + ' · ' : '') + b.titel; };
  const leser = id => S.leser.find(l => l.id === id);
  const kind = id => S.schueler.find(s => s.id === id);
  const capVon = lid => Verteilung.kapazitaet(leser(lid), S.einst, S.schueler.length);
  const unbegr = lid => Verteilung.unbegrenzt(leser(lid));
  const capTxt = lid => unbegr(lid) ? '∞' : String(capVon(lid));
  const ueberVoll = (lid, n) => !unbegr(lid) && n > capVon(lid);
  // Plätze-Eingabe: Zahl · ∞/unbegrenzt/beliebig/egal/- = unbegrenzt · leer = Einstellung
  function plaetzeAus(t) {
    t = norm(String(t == null ? '' : t)).toLowerCase();
    if (/^(∞|unbegrenzt|unendlich|beliebig|egal|-|–|offen)$/.test(t)) return 'unbegrenzt';
    const v = parseInt(t, 10);
    return v > 0 ? v : '';
  }
  const regel = k => Verteilung.regeln(S.einst)[k];
  function leserName(L) {
    if (!L) return '–';
    if (L.name) return L.name;
    if (LA()) return L.buch ? 'N. N. (Buch ' + buch(L.buch).nr + ')' : 'N. N. (weitere Lesekraft)';
    return L.buch ? 'N. N. (' + BG().angebot + ' ' + (buch(L.buch).nr || buch(L.buch).titel) + ')' : 'N. N. (zusätzlich)';
  }
  // „Raum “ nur vor kurze Raumnummern („7a“, „GR 5“, „112“, „A 1.04“); Orte wie „Stadtbibliothek“ bleiben, wie sie sind
  const raumCode = r => /^[A-Za-zÄÖÜäöü]{0,3}\s?\d{1,4}[a-z]?(\.\d{1,3})?$/.test(norm(r));
  const raumTxt = r => (/^(raum|ort)\b/i.test(r) || !raumCode(r) ? r : 'Raum ' + r);
  const raumKopf = () => LA() ? 'Raum' : 'Raum / Ort';
  // Ort / Hinweis je Runde: eigener Wert dieser Runde, sonst der allgemeine des Angebots
  const eigenR = (L, k, r) => !!(L && r && L[k] && norm(L[k][r] || ''));
  const ortIn = (L, r) => eigenR(L, 'ortR', r) ? norm(L.ortR[r]) : ((L && L.raum) || '');
  const hwIn = (L, r) => eigenR(L, 'hwR', r) ? norm(L.hwR[r]) : ((L && L.hinweis) || '');
  const ortAnders = (L, r) => eigenR(L, 'ortR', r) || eigenR(L, 'hwR', r);
  const ortZeile = (L, r) => [ortIn(L, r) ? raumTxt(ortIn(L, r)) : '', LA() ? '' : hwIn(L, r)].filter(Boolean).join(' · ');
  const rundenLabel = r => r.name + (r.zeit ? ' · ' + r.zeit : '');
  function klassen() { return [...new Set(S.schueler.map(s => s.klasse))].sort(de); }
  function sortKinder(a, b) { return de(a.nachname, b.nachname) || de(a.vorname, b.vorname); }
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3200); }

  // Freundes-/Partnerangaben: Anzahl Paare (jedes Paar nur einmal)
  function freundPaare() {
    const schon = new Set(), z = { mit: 0, ohne: 0 };
    S.schueler.forEach(s => ['mit', 'ohne'].forEach(art => (s[art] || []).forEach(id => {
      if (!kind(id)) return;
      const k = art + [s.id, id].sort().join('|'); if (schon.has(k)) return; schon.add(k); z[art]++;
    })));
    return z;
  }
  // Runden, in denen Gruppe lid als durchgehender Block läuft (sonst nur r)
  function blockRunden(r, lid) {
    const g = S.plan && S.plan.gruppen[r] && S.plan.gruppen[r][lid];
    if (!g || !g.block) return [r];
    return S.runden.map(x => x.id).filter(x => S.plan.gruppen[x] && S.plan.gruppen[x][lid] && S.plan.gruppen[x][lid].block);
  }
  function rangVon(s, r) {
    if (!S.plan || !S.plan.zuteilung[r] || !(s.id in S.plan.zuteilung[r])) return undefined;
    const l = S.plan.zuteilung[r][s.id];
    const g = l && S.plan.gruppen[r][l];
    return Verteilung.rang(s, r, g ? g.buch : null);
  }
  function rangChip(rg) {
    if (rg === undefined) return '';
    if (rg === null) return '<span class="rang rx" title="kein Platz">!</span>';
    if (rg === 0) return '<span class="rang r0" title="hat nicht gewählt – zugeteilt">✱</span>';
    if (rg === -1) return '<span class="rang rn" title="kein Wunsch erfüllt (Notlösung)">✗</span>';
    return '<span class="rang ' + (rg <= 3 ? 'r' + rg : 'rw') + '" title="' + rg + '. Wunsch">' + rg + '</span>';
  }
  function gruppenVon(r) { // [{L, buch, kopie, kinder:[]}]
    if (!S.plan || !S.plan.gruppen[r]) return [];
    const g = S.plan.gruppen[r], z = S.plan.zuteilung[r] || {};
    const out = S.leser.filter(L => g[L.id]).map(L => ({ L, buch: g[L.id].buch, kopie: g[L.id].kopie, block: !!g[L.id].block, kinder: [] }));
    const idx = {}; out.forEach(x => { idx[x.L.id] = x; });
    S.schueler.forEach(s => { const l = z[s.id]; if (l && idx[l]) idx[l].kinder.push(s); });
    out.forEach(x => x.kinder.sort(sortKinder));
    return out;
  }
  function ohnePlatz(r) {
    if (!S.plan || !S.plan.zuteilung[r]) return [];
    const z = S.plan.zuteilung[r];
    return S.schueler.filter(s => s.id in z && !z[s.id]).sort(sortKinder);
  }
  function download(name, inhalt, typ) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([inhalt], { type: typ }));
    a.download = name.replace(/[\\/:*?"<>|]+/g, '_');
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function grundTxt(a) {
    switch (a.code) {
      case 'nicht': return 'nicht gewählt';
      case 'wenig': return 'nur ' + a.anzahl + '× gewählt';
      case 'klein': return 'nur ' + a.anzahl + ' SuS in der Gruppe';
      case 'person': return a.statt ? leserName(leser(a.leser)) + (LA() ? ' liest' : ' leitet') + ' gleichzeitig „' + buch(a.statt).titel + '“ (mehr gewählt) und hat dafür keine Zeit' : (LA() ? 'Lesekraft liest in dieser Runde schon ein anderes Buch' : BG().leitung + ' ist hier schon für eine andere Gruppe eingeteilt');
    }
    return a.grund || '';
  }

  /* ================= Dateien lesen (CSV, Excel .xlsx, Word .docx) ================= */
  function dekodieren(buf) {
    const b = new Uint8Array(buf);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^\uFEFF/, ''); }
    catch (e) { return new TextDecoder('windows-1252').decode(b); }
  }
  function csvLesen(text) {
    const erste = text.split(/\r?\n/)[0] || '';
    const trenn = [';', '\t', ','].sort((a, b) => erste.split(b).length - erste.split(a).length)[0];
    const zeilen = []; let z = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === trenn) { z.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; z.push(f); zeilen.push(z); z = []; f = ''; }
      else f += c;
    }
    if (f !== '' || z.length) { z.push(f); zeilen.push(z); }
    return zeilen.filter(r => r.some(x => x.trim() !== ''));
  }
  const norm = s => String(s == null ? '' : s).normalize('NFC').trim().replace(/\s+/g, ' ');
  async function zipEintrag(buf, pfad) {
    const dv = new DataView(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return null;
    const n = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true);
    for (let k = 0; k < n; k++) {
      const meth = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nlen = dv.getUint16(off + 28, true),
        elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, off + 46, nlen));
      if (name === pfad || name.replace(/\\/g, '/') === pfad) {
        const ln = dv.getUint16(lho + 26, true), le = dv.getUint16(lho + 28, true);
        const data = new Uint8Array(buf, lho + 30 + ln + le, csize);
        if (meth === 0) return new TextDecoder().decode(data);
        const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
        return new TextDecoder().decode(out);
      }
      off += 46 + nlen + elen + clen;
    }
    return null;
  }
  function docxTabellen(xmlText) {
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
    const zeilen = [];
    Array.from(xml.getElementsByTagNameNS(W, 'tr')).forEach(tr => {
      const zellen = Array.from(tr.childNodes).filter(n => n.localName === 'tc').map(tc =>
        Array.from(tc.getElementsByTagNameNS(W, 'p')).map(p => Array.from(p.getElementsByTagNameNS(W, 't')).map(t => t.textContent).join('')).map(norm).filter(Boolean).join('\n'));
      zeilen.push(zellen);
    });
    return zeilen;
  }
  // Excel (.xlsx): erstes Tabellenblatt, gemeinsame Texte, Inline-Texte, Zahlen, Lücken in den Zellbezügen
  async function xlsxLesen(buf) {
    const DP = new DOMParser();
    const wb = await zipEintrag(buf, 'xl/workbook.xml');
    if (!wb) throw new Error('keine Excel-Datei (.xlsx)');
    let pfad = 'xl/worksheets/sheet1.xml';
    try {
      const wx = DP.parseFromString(wb, 'application/xml');
      const sh = wx.getElementsByTagNameNS('*', 'sheet')[0];
      const rid = sh && (sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id'));
      const rels = await zipEintrag(buf, 'xl/_rels/workbook.xml.rels');
      if (rid && rels) {
        const rel = Array.from(DP.parseFromString(rels, 'application/xml').getElementsByTagNameNS('*', 'Relationship')).find(x => x.getAttribute('Id') === rid);
        if (rel) { const t = rel.getAttribute('Target') || ''; pfad = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
      }
    } catch (e) { /* Standardpfad */ }
    const xml = (await zipEintrag(buf, pfad)) || (await zipEintrag(buf, 'xl/worksheets/sheet1.xml'));
    if (!xml) throw new Error('kein Tabellenblatt gefunden');
    const sst = [];
    const ssx = await zipEintrag(buf, 'xl/sharedStrings.xml');
    if (ssx) Array.from(DP.parseFromString(ssx, 'application/xml').getElementsByTagNameNS('*', 'si')).forEach(si => {
      sst.push(Array.from(si.getElementsByTagNameNS('*', 't')).filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
    });
    const spalteNr = buchst => buchst.split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
    const zeilen = [];
    Array.from(DP.parseFromString(xml, 'application/xml').getElementsByTagNameNS('*', 'row')).forEach(row => {
      const z = []; let naechste = 0;
      Array.from(row.childNodes).filter(c => c.localName === 'c').forEach(c => {
        const ref = (c.getAttribute('r') || '').match(/^([A-Z]+)/);
        const ci = ref ? spalteNr(ref[1]) : naechste;
        const t = c.getAttribute('t');
        const v = Array.from(c.childNodes).find(x => x.localName === 'v');
        let wert = '';
        if (t === 's') wert = v ? (sst[parseInt(v.textContent, 10)] || '') : '';
        else if (t === 'inlineStr') { const is = Array.from(c.childNodes).find(x => x.localName === 'is'); wert = is ? Array.from(is.getElementsByTagNameNS('*', 't')).map(x => x.textContent).join('') : ''; }
        else if (t === 'b') wert = v ? (v.textContent === '1' ? 'WAHR' : 'FALSCH') : '';
        else {
          wert = v ? v.textContent : '';
          if (t !== 'str' && t !== 'e' && /^-?\d+\.\d{7,}$/.test(wert)) wert = String(+parseFloat(wert).toFixed(6));
        }
        while (z.length < ci) z.push('');
        z[ci] = wert; naechste = ci + 1;
      });
      zeilen.push(z);
    });
    return zeilen.filter(r => r.some(x => String(x).trim() !== ''));
  }
  async function tabelleLesen(f) {
    const buf = await f.arrayBuffer();
    if (/\.xlsx$/i.test(f.name)) return xlsxLesen(buf);
    if (/\.docx$/i.test(f.name)) { const xml = await zipEintrag(buf, 'word/document.xml'); if (!xml) throw new Error('keine Word-Datei'); return docxTabellen(xml); }
    return csvLesen(dekodieren(buf));
  }
  const XLS_HINWEIS = 'Ältere Excel-Dateien (.xls) kann die App nicht lesen.\nBitte die Datei in Excel öffnen und mit „Speichern unter …“ als „Excel-Arbeitsmappe (.xlsx)“ oder „CSV (Trennzeichen-getrennt)“ sichern.';

  /* ================= Wahldaten: Spalten erkennen und auswerten ================= */
  function klasseAus(werte) { // mehrere Klassen-Spalten (IServ: „Zusätzliche Informationen“, „Gruppe“): erste passende zählt
    let letzte = '';
    for (const v of werte) {
      const k = norm(v).replace(/^klasse\s*/i, '');
      if (/^\d{1,2}\s?[a-z]?$/i.test(k)) return k.replace(/\s+/g, '').toLowerCase();
      if (k) letzte = k;
    }
    return letzte.replace(/\s+/g, '').toLowerCase() || '?';
  }
  function buchAus(roh) {
    const t = norm(roh); if (!t) return null;
    const m = t.match(/^(\d+)\s*[.)]?\s*(.*)$/);
    if (m) return { id: m[1].padStart(2, '0'), nr: parseInt(m[1], 10), titel: m[2] || t, roh: t };
    return { id: t.toLowerCase(), nr: '', titel: t, roh: t };
  }
  function startAus(zeit, sonst) {
    const m = String(zeit || '').match(/(\d{1,2})(?:[:.](\d{2}))?/);
    return m ? parseInt(m[1], 10) * 100 + parseInt(m[2] || '0', 10) : (sonst === undefined ? 9999 : sonst);
  }
  function rundeAusDatei(name, i) {
    const n = name.replace(/\.[^.]+$/, '');
    let zeit = '', start = 9999;
    const m = n.match(/(\d{1,2})(?:[_:.](\d{2}))?\s*-\s*(\d{1,2})(?:[_:.](\d{2}))?\s*Uhr/i);
    if (m) {
      zeit = m[1] + ':' + (m[2] || '00') + '–' + m[3] + ':' + (m[4] || '00');
      start = parseInt(m[1], 10) * 100 + parseInt(m[2] || '0', 10);
    }
    const rom = n.match(/\b(IV|I{1,3})\b/);
    const datum = (n.match(/\d{1,2}\.\d{1,2}\.\d{4}/) || [''])[0];
    return { name: BG().runde + ' ' + (rom ? rom[1] : (i + 1)), zeit, start, datei: name, datum };
  }
  const ROEMISCH = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
  const ORD_KLEIN = { erst: 1, zweit: 2, dritt: 3, viert: 4, 'fünft': 5, fuenft: 5, sechst: 6, siebt: 7, acht: 8, neunt: 9, zehnt: 10 };
  // Kopf einer Wunsch-Spalte: „Erstwunsch“, „1. Wahl“, „Wunsch 2“, „Projekt 1“, „Runde 2 Wunsch 1“, „Tag 1 – 1. Wahl“ …
  function wunschAus(kopf) {
    let t = norm(kopf).toLowerCase();
    if (!t || /(^|[\s-])id$|\bid\b/.test(t)) return null;
    let rundeNr = null;
    const RW = '(runde|tag|halbjahr|hj|block|termin|zeitraum|durchgang|woche|epoche|quartal|zeitschiene|schiene)';
    let m = t.match(new RegExp('\\b' + RW + '\\s*(\\d+|[ivx]+)\\b'));
    if (m) { rundeNr = /\d/.test(m[2]) ? parseInt(m[2], 10) : ROEMISCH[m[2]] || null; t = t.replace(m[0], ' '); }
    else if ((m = t.match(new RegExp('\\b(\\d+)\\s*\\.\\s*' + RW + '\\b')))) { rundeNr = parseInt(m[1], 10); t = t.replace(m[0], ' '); }
    const W = '(wunsch|wahl|priorität|prioritaet|prio|präferenz|praeferenz|option|projekt|kurs|buch|angebot|favorit)';
    let rang = null;
    if ((m = t.match(/(erst|zweit|dritt|viert|fünft|fuenft|sechst|siebt|acht|neunt|zehnt)\s*-?\s*(wunsch|wahl|priorität|präferenz)/))) rang = ORD_KLEIN[m[1]];
    else if ((m = t.match(new RegExp('(\\d+)\\s*\\.?\\s*' + W)))) rang = parseInt(m[1], 10);
    else if ((m = t.match(new RegExp(W + '\\s*(?:nr\\.?\\s*)?(\\d+)')))) rang = parseInt(m[2], 10);
    else if (/^[\s–-]*(wunsch|wahl)[\s–-]*$/.test(t)) rang = 1;
    if (!(rang >= 1 && rang <= 30)) return null;
    return { runde: rundeNr, rang };
  }
  function autoWahl(kopf) {
    const rollen = kopf.map(() => 'ign'), h = kopf.map(x => norm(x).toLowerCase());
    const genommen = {}; const wl = [];
    h.forEach((t, i) => {
      if (!t) return;
      let rolle = null;
      if (/nicht\s*(zusammen|mit)|^ohne\b|getrennt/.test(t)) { rollen[i] = 'ohne'; return; }
      if (/partner|freund|zusammen\s*mit|^mit\s*wem|wunschpartner|^mit$/.test(t)) { rollen[i] = 'mit'; return; }
      if (/^vorgabe/.test(t)) rolle = 'vg';
      else if (/^(besitzer|herkunft)/.test(t)) rolle = 'her';
      else if (/leitung|leiter|lehrkr|lehrer|betreu|verantwort|vorles|referent/.test(t) && !wunschAus(t)) rolle = 'lz';
      else if (/name/.test(t) && /vor.*nach|nach.*vor/.test(t)) rolle = 'name';
      else if (/^(vorname|rufname)/.test(t)) rolle = 'vn';
      else if (/^(nachname|familienname|zuname)/.test(t)) rolle = 'nn';
      else if (/^(name|schüler|schueler|teilnehmer|kind)\b/.test(t)) rolle = 'name';
      else if (/^(zusätzliche informationen|zus|gruppe|klasse|lerngruppe|kl\b)/.test(t)) rolle = 'kl';
      else { const w = wunschAus(t); if (w) wl.push(Object.assign({ i }, w)); return; }
      if (rolle === 'kl') { if ((genommen.kl || 0) < 2) { rollen[i] = 'kl'; genommen.kl = (genommen.kl || 0) + 1; } return; }
      if (genommen[rolle]) return;
      rollen[i] = rolle; genommen[rolle] = true;
    });
    // „Name“ neben „Vorname“ ist meist der Nachname
    const iName = rollen.indexOf('name');
    if (iName >= 0 && genommen.vn && !genommen.nn) rollen[iName] = 'nn';
    else if (iName >= 0 && genommen.nn && !genommen.vn) rollen[iName] = 'vn';
    const rn = new Set(wl.filter(w => w.runde).map(w => w.runde));
    const modus = rn.size >= 2 ? 'mehrere' : 'eine';
    const nR = modus === 'mehrere' ? Math.max(...rn) : 1;
    wl.forEach(w => {
      const X = modus === 'mehrere' ? (w.runde || 1) : 1;
      const r = 'w:' + X + ':' + w.rang;
      if (!rollen.includes(r)) rollen[w.i] = r;
    });
    rollen.forEach((r, i) => { if (r === 'vg') rollen[i] = 'vg:1'; }); // Vorgabe gilt zunächst für die erste Runde
    return { rollen, modus, nR, wuensche: wl.length };
  }
  // Spaltenkopf wie „Ort Tag 2“, „Raum/Ort II“, „2. Runde Raum“, „Treffpunkt Montag“ → Runden-Schlüssel ('2' bzw. 'montag'), sonst ''
  const ROEM = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
  const TAGWORT = /(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|vormittag|nachmittag)/;
  function rundeSchluessel(t) {
    t = norm(t).toLowerCase();
    const n = t.match(/(^|[^\d.])(\d{1,2})(?!\d|\.\d)/);
    if (n && +n[2] > 0) return String(+n[2]);
    const r = t.match(/(?:^|[\s\/\-_(])(i{1,3}|iv|vi{0,3}|ix|x)\.?\)?$/);
    if (r && ROEM[r[1]]) return String(ROEM[r[1]]);
    const i = S.runden.findIndex(R => norm(R.name).length >= 3 && t.includes(norm(R.name).toLowerCase()));
    if (i >= 0) return String(i + 1);
    const w = t.match(TAGWORT);
    return w ? w[1] : '';
  }
  // Schlüssel → Runden-ID (Nummer = Position, Wort = Name enthält es); null, solange unbekannt
  // Auswahl im Spalten-Fenster: „Raum / Ort – Tag 2“, „Treffpunkt / Hinweis – Tag 2“ …
  function ortROptionen(wert, o) {
    const B = BG(), keys = [];
    const n = Math.max(S.runden.length || 3, 1);
    for (let i = 1; i <= n; i++) keys.push(String(i));
    const m = String(wert || '').match(/^(ortR|hwR):(.+)$/);
    if (m && !keys.includes(m[2])) keys.push(m[2]);
    const name = k => /^\d+$/.test(k) ? (S.runden[+k - 1] ? S.runden[+k - 1].name : B.runde + ' ' + k) : k;
    return '<optgroup label="Nur in einer ' + esc(B.runde) + '">' + keys.map(k => o('ortR:' + k, 'Raum / Ort – ' + name(k)) + (LA() && wert !== 'hwR:' + k ? '' : o('hwR:' + k,'Treffpunkt / Hinweis – ' + name(k)))).join('') + '</optgroup>';
  }
  // Ort/Hinweis je Runde setzen; Runde noch unbekannt (Liste vor der Wahl) → merken, in abschliessen() auflösen
  function ortRSetzen(L, k, sk, v) {
    const rid = rundeAusSchluessel(sk);
    if (rid) { (L[k] = L[k] || {})[rid] = v; if (L.ortRoh) { delete L.ortRoh[k + ':' + sk]; if (!Object.keys(L.ortRoh).length) delete L.ortRoh; } }
    else (L.ortRoh = L.ortRoh || {})[k + ':' + sk] = v;
  }
  function rundeAusSchluessel(k) {
    if (/^\d+$/.test(k)) { const R = S.runden[+k - 1]; return R ? R.id : null; }
    const R = S.runden.find(x => x.name.toLowerCase().includes(k));
    return R ? R.id : null;
  }
  function autoLeitung(kopf) {
    const rollen = kopf.map(() => 'ign'), h = kopf.map(x => norm(x).toLowerCase());
    h.forEach((t, i) => {
      if (!t) return;
      let rolle = null;
      const rk = /treffpunkt|hinweis|bemerkung|raum|\bort\b|veranstaltungsort|location/.test(t) ? rundeSchluessel(t) : '';
      if (rk) rolle = (/treffpunkt|hinweis|bemerkung/.test(t) ? 'hwR:' : 'ortR:') + rk;
      else if (/läuft|laeuft|^tage?$|^runden?$|durchgehend|zeitraum|^dauer/.test(t)) rolle = 'laeuft';
      else if (/zielgruppe|jahrg|^klassen?$|^für\b/.test(t)) rolle = 'ziel';
      else if (/mindest|^min\b|minimum/.test(t)) rolle = 'min';
      else if (/plätze|plaetze|platz|^max|höchst|teilnehmerzahl|^anzahl/.test(t)) rolle = 'max';
      else if (/treffpunkt|hinweis|bemerkung|anmerkung|^info/.test(t)) rolle = 'hinweis';
      else if (/raum|^ort\b|ort$|veranstaltung|location/.test(t)) rolle = 'raum';
      else if (/vorle|lese|leitung|leiter|lehrkr|lehrer|kolleg|betreu|verantwort|^name/.test(t)) rolle = 'leitung';
      else if (/buch|titel|projekt|kurs|angebot|thema/.test(t)) rolle = 'angebot';
      if (rolle && !rollen.includes(rolle)) rollen[i] = rolle;
    });
    if (!rollen.includes('leitung')) { const i = h.findIndex((t, k) => t && rollen[k] === 'ign'); if (i >= 0) rollen[i] = 'leitung'; }
    return { rollen, modus: 'eine', nR: 1 };
  }
  function kopfZeile(zeilen, art) {
    if (art === 'leitung') { const i = zeilen.findIndex(z => z.some(c => /buch|titel|projekt|kurs|angebot|thema/i.test(c))); if (i >= 0) return i; }
    const i = zeilen.findIndex(z => z.filter(c => norm(c) !== '').length >= 2);
    return i < 0 ? 0 : i;
  }
  function nameFormatAus(zeilen, kopf, rollen) {
    const i = rollen.indexOf('name'); if (i < 0) return 'nv';
    const werte = zeilen.slice(kopf + 1).map(z => norm(z[i])).filter(Boolean);
    return werte.filter(v => v.includes(',')).length * 2 >= werte.length ? 'nv' : 'vn';
  }
  function gemerkt() { try { return JSON.parse(localStorage.getItem(SPEICHER_ZUORDNUNG) || '{}') || {}; } catch (e) { return {}; } }
  function merken(sig, st) {
    const g = gemerkt();
    g[sig] = { rollen: st.rollen, modus: st.modus, nR: st.nR, nameFormat: st.nameFormat };
    try { localStorage.setItem(SPEICHER_ZUORDNUNG, JSON.stringify(g)); } catch (e) { /* egal */ }
  }

  /* ---------- Leitung im Angebots-Titel erkennen: „Zirkus (Frau Meier)“, „Zirkus – Hr. Schulz“,
     „Zirkus / Meier, Schulz“, „Kochen bei Frau Ahrens“ ----------
     Geteilt wird nur, wenn der Rest wie ein Name aussieht: sicher bei Frau/Herr/Hr./Fr./Dr. oder einem
     Namen aus der geladenen Liste der Leitungen; bei bloßen Namen („Meier, Schulz“) nur, wenn fast alle
     Angebote so aufgebaut sind. Untertitel wie „Josse – Was ist schon normal?“ bleiben ganz. */
  const ANREDE = /^(frau|herr|hr\.?|fr\.?|dr\.?|prof\.?)\s+\S/i;
  let weitereNamen = []; // Nachnamen, die in derselben Datei schon mit Frau/Herr vorkamen
  function bekannteLeitung(t) {
    const n = norm(t).toLowerCase().replace(/^(frau|herr|hr\.?|fr\.?|dr\.?)\s+/, '');
    if (n.length < 3) return false;
    if (weitereNamen.includes(n)) return true;
    return S.leser.some(L => {
      const m = norm(L.name || '').toLowerCase().replace(/^(frau|herr|hr\.?|fr\.?|dr\.?)\s+/, '');
      return m && (m === n || m.split(/[\s,]+/).includes(n));
    });
  }
  const NAMENSWORT = /^[A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ][a-zäöüß]+)?\.?$/;
  function personArt(rest) {
    rest = norm(rest);
    if (!rest || rest.length > 50 || /[?!:;0-9"„“]/.test(rest)) return null;
    const teile = rest.split(/\s*(?:,|&|\+|\/|\bund\b)\s*/).map(norm).filter(Boolean);
    if (!teile.length || teile.length > 4) return null;
    const schwach = t => t.split(' ').length <= 2 && t.split(' ').every(w => NAMENSWORT.test(w));
    const sicher = t => (ANREDE.test(t) && t.split(' ').length <= 3) || bekannteLeitung(t);
    if (teile.every(t => sicher(t) || schwach(t)) && teile.some(sicher)) return 'sicher';
    if (teile.every(schwach)) return 'schwach';
    return null;
  }
  function leitungImTitel(werte) {
    const muster = [/^(.+?)\s*\(([^()]+)\)\s*$/, /^(.+?)\s+bei\s+(.+)$/i, /^(.+)\s+[–—-]\s+(.+)$/, /^(.+?)\s*\/\s*(.+)$/];
    // 1. Durchgang: Namen mit Anrede sammeln („Frau Meier“ → „meier“), damit „Garten / Meier, Schulz“ erkannt wird
    weitereNamen = [];
    werte.forEach(v => muster.forEach(m => {
      const x = v.match(m); if (!x) return;
      norm(x[2]).split(/\s*(?:,|&|\+|\/|\bund\b)\s*/).forEach(t => { if (ANREDE.test(t) && t.split(' ').length <= 3) weitereNamen.push(t.split(' ').pop().toLowerCase()); });
    }));
    const kand = {};
    let sicher = 0, schwach = 0;
    werte.forEach(v => {
      for (const m of muster) {
        const x = v.match(m); if (!x) continue;
        const pa = personArt(x[2]);
        if (!pa || !norm(x[1])) continue;
        const leitung = norm(x[2]).split(/\s*(?:,|&|\+|\/|\bund\b)\s*/).filter(Boolean).join(' und ');
        kand[v] = { kopf: norm(x[1]), leitung, art: pa };
        if (pa === 'sicher') sicher++; else schwach++;
        break;
      }
    });
    weitereNamen = [];
    const einheitlich = werte.length >= 3 && sicher + schwach >= 0.7 * werte.length;
    const teilen = {};
    Object.keys(kand).forEach(v => { if (kand[v].art === 'sicher' || einheitlich) teilen[v] = { kopf: kand[v].kopf, leitung: kand[v].leitung }; });
    return { teilen, vorschlag: Object.keys(teilen).length > 0 && (einheitlich || sicher >= schwach) };
  }

  /* ---------- Dialog „Spalten zuordnen“ (Wahldateien und Leitungs-Dateien) ---------- */
  function zuordnungDialog(art, datei, zeilen, meta) {
    return new Promise(fertig => {
      const d = $('#dlg'), fm = $('#dlgInhalt');
      const breite = Math.max(1, ...zeilen.map(z => z.length));
      const st = { kopf: kopfZeile(zeilen, art), namen: [], zeiten: [] };
      const vorhandene = teil => S.runden.find(r => r.datei === datei && (r.teil || 0) === teil);
      function auto() {
        const kz = Array.from({ length: breite }, (_, i) => (zeilen[st.kopf] || [])[i] || '');
        st.sig = art + '|' + kz.map(x => norm(x).toLowerCase()).join('|');
        const a = art === 'wahl' ? autoWahl(kz) : autoLeitung(kz);
        const gem = gemerkt()[st.sig];
        if (gem && Array.isArray(gem.rollen) && gem.rollen.length === breite) {
          Object.assign(st, { rollen: gem.rollen.slice(), modus: gem.modus || 'eine', nR: gem.nR || 1, nameFormat: gem.nameFormat || '' }); st.quelle = 'gemerkt';
        } else { Object.assign(st, { rollen: a.rollen, modus: a.modus, nR: a.nR, nameFormat: '' }); st.quelle = 'auto'; }
        if (!st.nameFormat) st.nameFormat = nameFormatAus(zeilen, st.kopf, st.rollen);
        rundenVorbelegen();
      }
      function rundenVorbelegen() {
        if (art !== 'wahl') return;
        if (st.modus === 'eine') {
          const R = vorhandene(0);
          if (st.namen[0] === undefined || st.namenAus !== 'eine') { st.namen = [R ? R.name : meta.name]; st.zeiten = [R ? R.zeit : meta.zeit]; }
        } else {
          if (st.namenAus === 'eine' || st.namenAus === undefined) { st.namen = []; st.zeiten = []; }
          for (let X = 1; X <= st.nR; X++) {
            if (st.namen[X - 1] !== undefined) continue;
            const R = vorhandene(X);
            st.namen[X - 1] = R ? R.name : BG().runde + ' ' + X; st.zeiten[X - 1] = R ? R.zeit : '';
          }
        }
        st.namenAus = st.modus;
      }
      const rName = X => st.modus !== 'eine' ? (st.namen[X - 1] || BG().runde + ' ' + X) : '';
      function optionen(wert) {
        const o = (v, t) => '<option value="' + v + '"' + (v === wert ? ' selected' : '') + '>' + esc(t) + '</option>';
        if (art === 'leitung') return o('ign', '– ignorieren –') + o('leitung', BG().leitung + ' (Name)') + o('angebot', BG().angebot) + o('raum', 'Raum / Ort') + o('hinweis', 'Treffpunkt / Hinweis') + o('max', 'Plätze') + o('min', 'Mindestzahl') + o('ziel', 'Zielgruppe') + o('laeuft', 'Läuft über (' + BG().runden + ')') + ortROptionen(wert, o);
        let h = o('ign', '– ignorieren –') + o('vn', 'Vorname') + o('nn', 'Nachname') + o('name', 'Name (Vor- und Nachname)') + o('kl', 'Klasse') + o('her', 'Herkunft (IServ „Besitzer“)') +
          o('mit', 'Partner/Freund (zusammen mit)') + o('ohne', 'nicht zusammen mit') + o('lz', BG().leitung + ' des Angebots in dieser Zeile');
        const maxRang = st.rollen.reduce((m, r) => { const x = r.match(/^w:\d+:(\d+)$/); return x ? Math.max(m, +x[1]) : m; }, 0);
        const K = Math.max(6, maxRang + 1);
        if (st.modus !== 'mehrere') {
          h += o('vg:1', 'Vorgabe (feste Zuordnung)');
          h += '<optgroup label="Wünsche">'; for (let k = 1; k <= K; k++) h += o('w:1:' + k, 'Wunsch ' + k); h += '</optgroup>';
        } else for (let X = 1; X <= st.nR; X++) {
          h += '<optgroup label="' + esc(rName(X)) + '">' + o('vg:' + X, rName(X) + ' – Vorgabe');
          for (let k = 1; k <= K; k++) h += o('w:' + X + ':' + k, rName(X) + ' – Wunsch ' + k);
          h += '</optgroup>';
        }
        return h;
      }
      function zeichnen() {
        const B = BG();
        const kz = zeilen[st.kopf] || [];
        const daten = zeilen.slice(st.kopf + 1);
        let h = '<h3>Spalten zuordnen <span class="leise" style="font-weight:400">– ' + esc(datei) + '</span></h3>';
        h += '<p class="leise" style="margin-top:0">' + (st.quelle === 'gemerkt' ? '✓ Zuordnung wie beim letzten Mal (gleiche Spaltenköpfe) – bitte kurz prüfen.' : 'Die App hat die Spalten vorgeschlagen – bitte prüfen und bei Bedarf ändern.') +
          ' ' + daten.length + ' Datenzeilen. Kopfzeile ist Zeile <input type="number" id="zKopf" min="1" max="' + zeilen.length + '" value="' + (st.kopf + 1) + '" style="width:60px">.</p>';
        h += '<div class="zmodus zart"><b>Diese Datei enthält:</b><label><input type="radio" name="zArt" value="wahl"' + (art === 'wahl' ? ' checked' : '') + '> Wahlen der SuS</label>' +
          '<label><input type="radio" name="zArt" value="leitung"' + (art === 'leitung' ? ' checked' : '') + '> Liste mit ' + esc(B.angebote) + 'n/' + esc(B.leitungenDat) + '</label></div>';
        if (art === 'wahl') {
          h += '<div class="zmodus"><label><input type="radio" name="zModus" value="eine"' + (st.modus === 'eine' ? ' checked' : '') + '> Diese Datei enthält <b>1 ' + esc(B.runde) + '</b></label>' +
            '<label><input type="radio" name="zModus" value="mehrere"' + (st.modus === 'mehrere' ? ' checked' : '') + '> Diese Datei enthält <b>mehrere ' + esc(B.runden) + '</b></label>' +
            '<label title="Die SuS wählen einmal (z. B. 5 Wünsche). Jede:r bekommt in jeder ' + esc(B.runde) + ' ' + ar('einen') + ' andere' + (B.genus === 'm' ? 'n' : (B.genus === 'f' ? '' : 's')) + ' ' + esc(B.angebot) + '."><input type="radio" name="zModus" value="alle"' + (st.modus === 'alle' ? ' checked' : '') + '> <b>Eine Wahlliste für alle ' + esc(B.runden) + '</b></label></div>';
          if (st.modus === 'alle') h += '<p class="leise" style="margin:4px 0">Die Wünsche gelten für alle ' + esc(B.runden) + ' – jede:r bekommt pro ' + esc(B.runde) + ' ' + ar('einen') + ' andere' + (B.genus === 'm' ? 'n' : (B.genus === 'f' ? '' : 's')) + ' ' + esc(B.angebot) + ' (Regel „kein ' + esc(B.angebot) + ' doppelt“). Eine Vorgabe-Spalte gilt für ' + esc(B.runde) + ' 1.</p>';
          h += '<div class="zrunden">';
          if (st.modus === 'eine') {
            h += '<label>Name<input type="text" data-zname="0" value="' + esc(st.namen[0] || '') + '"></label><label>Zeit (optional)<input type="text" data-zzeit="0" value="' + esc(st.zeiten[0] || '') + '" placeholder="18:00–18:30"></label>';
            if (vorhandene(0)) h += '<span class="leise" style="align-self:end">Diese Datei wurde schon eingelesen – sie wird neu eingelesen.</span>';
          } else {
            h += '<label>Anzahl ' + esc(B.runden) + '<input type="number" id="zAnzahl" min="2" max="12" value="' + st.nR + '" style="width:70px"></label>';
            for (let X = 1; X <= st.nR; X++) h += '<label>' + esc(B.runde) + ' ' + X + '<input type="text" data-zname="' + (X - 1) + '" value="' + esc(st.namen[X - 1] || '') + '"></label><label>Zeit<input type="text" data-zzeit="' + (X - 1) + '" value="' + esc(st.zeiten[X - 1] || '') + '" style="width:110px"></label>';
          }
          h += '</div>';
          if (st.rollen.includes('name')) h += '<p style="margin:6px 0">Spalte „Name“ hat die Form <select id="zFormat"><option value="nv"' + (st.nameFormat === 'nv' ? ' selected' : '') + '>Nachname, Vorname (auch ohne Komma)</option><option value="vn"' + (st.nameFormat === 'vn' ? ' selected' : '') + '>Vorname Nachname</option></select></p>';
          // Leitung im Titel, z. B. „Zirkus (Frau Meier)“
          const werte = new Set();
          st.rollen.forEach((r, i) => { if (/^(w:|vg:)/.test(r)) daten.forEach(zl => { const v = norm(String(zl[i] || '')); if (v) werte.add(v); }); });
          const tl = leitungImTitel([...werte]);
          st.teilenMoeglich = tl.teilen;
          if (st.teilen === undefined) st.teilen = tl.vorschlag;
          const bsp = Object.entries(tl.teilen).slice(0, 3);
          if (bsp.length) h += '<div class="zteilen"><label><input type="checkbox" id="zTeilen"' + (st.teilen ? ' checked' : '') + '> Die ' + esc(B.angebote) + ' enthalten die ' + esc(B.leitung) + ', z. B. „' + esc(bsp[0][0]) + '“ → aufteilen in ' + esc(B.angebot) + ' + ' + esc(B.leitung) + '</label>' +
            '<div class="leise" style="font-size:13px;margin:2px 0 0 24px">' + bsp.map(([roh, x]) => '„' + esc(roh) + '“ → <b>' + esc(x.kopf) + '</b> · ' + esc(x.leitung)).join('<br>') + (Object.keys(tl.teilen).length > 3 ? '<br>… insgesamt ' + Object.keys(tl.teilen).length + ' ' + esc(B.angebote) : '') + '</div></div>';
        }
        h += '<div class="zvorschau"><table><thead><tr>';
        for (let i = 0; i < breite; i++) h += '<th><select data-zspalte="' + i + '" class="' + (st.rollen[i] === 'ign' ? 'zign' : 'zgesetzt') + '">' + optionen(st.rollen[i]) + '</select></th>';
        h += '</tr><tr class="zkopf">';
        for (let i = 0; i < breite; i++) h += '<th>' + esc(kz[i] || '') + '</th>';
        h += '</tr></thead><tbody>';
        daten.slice(0, 5).forEach(z => { h += '<tr>'; for (let i = 0; i < breite; i++) h += '<td class="' + (st.rollen[i] === 'ign' ? 'zign' : '') + '">' + esc(String(z[i] || '').replace(/\n/g, ' / ')) + '</td>'; h += '</tr>'; });
        h += '</tbody></table></div><p id="zFehler" style="color:var(--rot);margin:8px 0 0"></p>';
        h += '<div class="dlgknoepfe"><button type="button" id="zAbbruch">Abbrechen</button><button type="button" class="haupt" id="zOk">Übernehmen</button></div>';
        fm.innerHTML = h;
        $$('[data-zspalte]', fm).forEach(sel => sel.addEventListener('change', () => {
          const i = +sel.dataset.zspalte, v = sel.value;
          if (v !== 'ign' && v !== 'kl' && v !== 'mit' && v !== 'ohne') st.rollen.forEach((r, k) => { if (k !== i && r === v) st.rollen[k] = 'ign'; });
          st.rollen[i] = v;
          if (v === 'name') st.nameFormat = nameFormatAus(zeilen, st.kopf, st.rollen);
          zeichnen();
        }));
        $$('input[name=zModus]', fm).forEach(rb => rb.addEventListener('change', () => {
          st.modus = rb.value;
          if (st.modus !== 'mehrere') st.rollen = st.rollen.map(r => /^(w:|vg:)/.test(r) && !/^(w:1:|vg:1$)/.test(r) ? 'ign' : r);
          st.nR = st.modus === 'eine' ? 1 : Math.max(2, st.nR);
          rundenVorbelegen(); zeichnen();
        }));
        const an = $('#zAnzahl', fm);
        if (an) an.addEventListener('change', () => {
          st.nR = Math.min(12, Math.max(2, parseInt(an.value, 10) || 2));
          st.rollen = st.rollen.map(r => { const x = r.match(/^(?:w|vg):(\d+)/); return x && +x[1] > st.nR ? 'ign' : r; });
          rundenVorbelegen(); zeichnen();
        });
        $$('[data-zname]', fm).forEach(i => i.addEventListener('input', () => { st.namen[+i.dataset.zname] = i.value; }));
        $$('[data-zname]', fm).forEach(i => i.addEventListener('change', () => { if (st.modus === 'mehrere') zeichnen(); })); // Namen stehen in den Spaltenlisten
        $$('[data-zzeit]', fm).forEach(i => i.addEventListener('input', () => { st.zeiten[+i.dataset.zzeit] = i.value; }));
        const fo = $('#zFormat', fm); if (fo) fo.addEventListener('change', () => { st.nameFormat = fo.value; });
        const zt = $('#zTeilen', fm); if (zt) zt.addEventListener('change', () => { st.teilen = zt.checked; });
        $$('input[name=zArt]', fm).forEach(rb => rb.addEventListener('change', () => { art = rb.value; st.kopf = kopfZeile(zeilen, art); st.teilen = undefined; auto(); zeichnen(); }));
        $('#zKopf', fm).addEventListener('change', e => { const v = parseInt(e.target.value, 10) - 1; if (v >= 0 && v < zeilen.length) { st.kopf = v; auto(); } zeichnen(); });
        $('#zAbbruch', fm).onclick = () => d.close();
        $('#zOk', fm).onclick = () => {
          const fehler = pruefen();
          if (fehler) { $('#zFehler', fm).textContent = fehler; return; }
          merken(st.sig, st);
          // Ergebnis erst im close-Ereignis melden: sonst trifft das verspätete close dieses Fensters das nächste (mehrere Dateien) und bricht es ab
          erledigt = { art, meta, kopf: st.kopf, rollen: st.rollen.slice(), modus: st.modus, nR: st.nR, namen: st.namen.slice(), zeiten: st.zeiten.slice(), nameFormat: st.nameFormat,
            teilen: art === 'wahl' && st.teilen && st.teilenMoeglich ? st.teilenMoeglich : null };
          d.close();
        };
      }
      function pruefen() {
        const r = st.rollen;
        if (art === 'leitung') return r.includes('leitung') || r.includes('angebot') ? '' : 'Bitte mindestens die Spalte „' + BG().leitung + '“ oder „' + BG().angebot + '“ zuordnen.';
        if (!r.includes('name') && !(r.includes('vn') && r.includes('nn'))) return 'Bitte „Vorname“ und „Nachname“ zuordnen – oder eine Spalte „Name (Vor- und Nachname)“.';
        for (let X = 1; X <= (st.modus !== 'eine' ? st.nR : 1); X++) {
          if (!r.some(x => x.startsWith('w:' + (st.modus === 'alle' ? 1 : X) + ':'))) return st.modus === 'mehrere' ? 'Für „' + rName(X) + '“ ist keine Wunsch-Spalte zugeordnet.' : 'Bitte mindestens eine Spalte als „Wunsch 1“ zuordnen.';
          if (st.modus !== 'eine' && !norm(st.namen[X - 1])) return 'Bitte alle Namen (' + BG().runde + ' 1, ' + BG().runde + ' 2 …) ausfüllen.';
        }
        return '';
      }
      let erledigt = null;
      auto();
      d.classList.add('breit');
      fm.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.target.dispatchEvent(new Event('change')); } };
      d.onclose = () => { d.classList.remove('breit'); fm.onkeydown = null; d.onclose = null; fertig(erledigt); };
      zeichnen();
      d.showModal();
    });
  }

  // Wahldatei nach der Zuordnung auswerten → eine Runde je Eintrag
  function wahlAuswerten(zeilen, z, meta) {
    const daten = zeilen.slice(z.kopf + 1);
    const idx = rolle => z.rollen.indexOf(rolle);
    const cV = idx('vn'), cN = idx('nn'), cName = idx('name'), cHer = idx('her');
    const cKl = z.rollen.map((r, i) => r === 'kl' ? i : -1).filter(i => i >= 0);
    function namen(zl) {
      let vn = cV >= 0 ? norm(zl[cV]) : '', nn = cN >= 0 ? norm(zl[cN]) : '';
      if (cName >= 0 && (cV < 0 || cN < 0)) {
        const t = norm(zl[cName]);
        let a = '', b = '';
        const teile = t.split(' ');
        if (t.includes(',')) { const k = t.indexOf(','); b = norm(t.slice(0, k)); a = norm(t.slice(k + 1)); } // „Nachname, Vorname“
        else if (z.nameFormat === 'nv') { b = teile.shift() || ''; a = teile.join(' '); }                  // „Nachname Vorname“
        else { b = teile.pop() || ''; a = teile.join(' '); }                                                  // „Vorname Nachname“
        if (cV < 0 && cN < 0) { vn = a; nn = b; }
        else if (cV < 0) vn = t; else nn = t;
      }
      return [vn, nn];
    }
    const mehr = z.modus !== 'eine';
    const nRunden = mehr ? z.nR : 1;
    const ps = [];
    const freunde = freundeAus(daten, z, namen);
    // Leitung im Titel abtrennen (falls im Fenster gewählt) und Leitungen je Angebot sammeln
    const leitungen = {}, cLz = idx('lz'), lzZaehler = {};
    const angebotAus = roh => {
      const v = norm(String(roh || ''));
      const t = z.teilen && z.teilen[v];
      if (!t) return buchAus(v);
      const b = buchAus(t.kopf);
      if (b && !leitungen[b.id]) leitungen[b.id] = t.leitung;
      return b;
    };
    for (let X = 1; X <= nRunden; X++) {
      const XW = z.modus === 'alle' ? 1 : X; // eine Wahlliste: dieselben Wunsch-Spalten für jede Runde
      const wc = z.rollen.map((r, i) => { const m = r.match(/^w:(\d+):(\d+)$/); return m && +m[1] === XW ? { i, k: +m[2] } : null; }).filter(Boolean).sort((a, b) => a.k - b.k).map(x => x.i);
      const cVg = idx('vg:' + X);
      const buecher = {}, eintraege = new Map();
      daten.forEach(zl => {
        const [vn, nn] = namen(zl);
        if (!vn && !nn) return;
        const kl = klasseAus(cKl.map(i => zl[i]));
        const id = (vn + '|' + nn + '|' + kl).toLowerCase();
        const w = [];
        wc.forEach(ci => {
          const b = angebotAus(zl[ci]); if (!b) return;
          if (!buecher[b.id]) buecher[b.id] = b;
          if (!w.includes(b.id)) w.push(b.id);
        });
        const bes = cHer >= 0 ? norm(zl[cHer]).toLowerCase() : '';
        const vg = cVg >= 0 ? angebotAus(zl[cVg]) : null;
        if (vg && !buecher[vg.id]) buecher[vg.id] = vg;
        // Spalte „Leitung in dieser Zeile“: gehört zum vorgegebenen bzw. erstgewählten Angebot – Mehrheit entscheidet
        if (cLz >= 0 && X === 1) {
          const ln = norm(String(zl[cLz] || '')), ang = vg ? vg.id : w[0];
          if (ln && ang) { const zz = lzZaehler[ang] = lzZaehler[ang] || {}; zz[ln] = (zz[ln] || 0) + 1; }
        }
        const fr = freunde.von[id];
        eintraege.set(id, { id, vn, nn, kl, w, herkunft: bes === 'nachmeldung' ? 'Nachmeldung' : (w.length ? 'Wahl' : 'ohne Wahl'), vorgabe: vg ? vg.id : null, mit: fr ? fr.mit : null, ohne: fr ? fr.ohne : null });
      });
      const name = norm(z.namen[mehr ? X - 1 : 0]) || meta.name;
      const zeit = norm(z.zeiten[mehr ? X - 1 : 0]);
      ps.push({
        meta: { name, zeit, start: startAus(zeit, mehr ? 9999 : meta.start), datei: meta.datei, teil: mehr ? X : 0, datum: meta.datum },
        buecher, eintraege: [...eintraege.values()], nW: wc.length, unklar: X === 1 ? freunde.unklar : [], leitungen
      });
    }
    Object.keys(lzZaehler).forEach(ang => {
      if (leitungen[ang]) return;
      const zz = lzZaehler[ang];
      leitungen[ang] = Object.keys(zz).sort((a, b) => zz[b] - zz[a])[0];
    });
    return ps;
  }
  /* Spalten „zusammen mit“ / „nicht zusammen mit“: Namen innerhalb derselben Datei suchen.
     Mehrere Namen durch ; / + & „und“ oder Zeilenumbruch getrennt. Erkannt werden „Vorname Nachname“,
     „Nachname, Vorname“, „Nachname Vorname“ und – wenn eindeutig – nur Nachname oder nur Vorname (auch mit Klasse dahinter). */
  function freundeAus(daten, z, namen) {
    const spalten = { mit: [], ohne: [] };
    z.rollen.forEach((r, i) => { if (r === 'mit' || r === 'ohne') spalten[r].push(i); });
    const erg = { von: {}, unklar: [] };
    if (!spalten.mit.length && !spalten.ohne.length) return erg;
    const cKl = z.rollen.map((r, i) => r === 'kl' ? i : -1).filter(i => i >= 0);
    const klein = t => norm(t).toLowerCase().replace(/[.]/g, '');
    const alle = [];
    daten.forEach(zl => {
      const [vn, nn] = namen(zl); if (!vn && !nn) return;
      const kl = klasseAus(cKl.map(i => zl[i]));
      alle.push({ id: (vn + '|' + nn + '|' + kl).toLowerCase(), vn: klein(vn), nn: klein(nn), kl: String(kl).toLowerCase(), zl });
    });
    function finde(text, selbst) {
      let t = klein(text).replace(/\(([^)]*)\)/g, ' $1 ');
      let kl = null;
      const km = t.match(/\b(\d{1,2}\s*[a-z]?)\s*$/); // Klasse am Ende, z. B. „Lena M. 6b“
      if (km) { kl = km[1].replace(/\s+/g, ''); t = norm(t.slice(0, km.index)); }
      const kand = alle.filter(a => a.id !== selbst.id && (!kl || a.kl === kl || a.kl.replace(/\D/g, '') === kl));
      const voll = t.includes(',') ? [norm(t.slice(t.indexOf(',') + 1)) + ' ' + norm(t.slice(0, t.indexOf(',')))] : [t];
      let treffer = kand.filter(a => voll.includes(a.vn + ' ' + a.nn) || voll.includes(a.nn + ' ' + a.vn));
      if (treffer.length !== 1) { const nur = kand.filter(a => a.nn === t); if (nur.length === 1) treffer = nur; }
      if (treffer.length !== 1) { const nur = kand.filter(a => a.vn === t); if (nur.length === 1) treffer = nur; }
      if (treffer.length !== 1) { // „Lena M“: Vorname + Anfang des Nachnamens
        const tl = t.split(' ');
        if (tl.length === 2) { const nur = kand.filter(a => a.vn === tl[0] && a.nn.startsWith(tl[1])); if (nur.length === 1) treffer = nur; }
      }
      return treffer.length === 1 ? treffer[0].id : null;
    }
    alle.forEach(a => {
      ['mit', 'ohne'].forEach(art => spalten[art].forEach(ci => {
        String(a.zl[ci] || '').split(/[;\/+&\n]|\bund\b/).map(norm).filter(x => x && x !== '-' && x !== '–').forEach(teil => {
          let id = finde(teil, a);
          if (!id && teil.includes(',')) { // „Lena, Tom“ = zwei Namen
            const ids = teil.split(',').map(norm).filter(Boolean).map(x => finde(x, a));
            if (ids.every(Boolean)) { const e = erg.von[a.id] = erg.von[a.id] || { mit: [], ohne: [] }; ids.forEach(x => { if (!e[art].includes(x)) e[art].push(x); }); return; }
          }
          if (!id) { erg.unklar.push(a.vn + ' ' + a.nn + ': „' + teil + '“'); return; }
          const e = erg.von[a.id] = erg.von[a.id] || { mit: [], ohne: [] };
          if (!e[art].includes(id)) e[art].push(id);
        });
      }));
    });
    return erg;
  }

  /* Was steht in der Datei? 'wahl' = Wahlen der SuS · 'leitung' = Liste der Angebote/Leitungen.
     Word → Liste. Sonst nach den Spaltenköpfen: mehrere Wunsch-Spalten → Wahl; Leitung + Angebot → Liste;
     Name + Wunsch → Wahl; nur Leitung oder Angebot und wenige Zeilen → Liste. Im Fenster änderbar. */
  function dateiArt(zeilen, name) {
    if (/\.docx$/i.test(name)) return 'leitung';
    const k = kopfZeile(zeilen, 'wahl');
    const kz = (zeilen[k] || []).map(x => norm(x).toLowerCase());
    const n = zeilen.length - k - 1;
    const wuensche = kz.filter(t => t && wunschAus(t)).length;
    const leit = kz.some(t => /leitung|leiter|lehrkr|lehrer|vorles|lesend|verantwort|betreu|referent|dozent|kolleg/.test(t));
    const ang = kz.some(t => /^(projekt|angebot|buch|kurs|titel|thema|workshop|ag)\b/.test(t) && !wunschAus(t));
    const namen = kz.some(t => /^(vorname|nachname|name|schüler|schueler|teilnehmer)/.test(t));
    if (wuensche >= 2) return 'wahl';
    if (leit && ang) return 'leitung';
    if (wuensche >= 1 && namen) return 'wahl';
    if ((leit || ang) && n <= 80) return 'leitung';
    return 'wahl';
  }
  function dialogZeigen(h) {
    return new Promise(fertig => { $('#dlgInhalt').innerHTML = h; const d = $('#dlg'); d.onclose = () => { d.onclose = null; fertig(); }; d.showModal(); });
  }
  // Eine oder mehrere Dateien – Wahlen und Listen der Leitungen gemischt, Reihenfolge egal
  async function dateienLaden(files) {
    files = Array.from(files);
    const xls = files.filter(f => /\.xls$/i.test(f.name));
    if (xls.length) alert(XLS_HINWEIS + '\n\n' + xls.map(f => f.name).join('\n'));
    files = files.filter(f => /\.(csv|txt|xlsx|docx)$/i.test(f.name));
    if (!files.length) { if (!xls.length) toast('Bitte CSV-, Excel- (.xlsx) oder Word-Dateien (.docx) wählen.'); return; }
    const gelesen = [], fehler = [];
    for (const f of files) {
      let zeilen;
      try { zeilen = await tabelleLesen(f); } catch (e) { fehler.push(f.name + ': ' + e.message); continue; }
      if (!zeilen.length) { fehler.push(f.name + ': ' + (/\.docx$/i.test(f.name) ? 'Keine Tabelle gefunden.' : 'Die Datei ist leer.')); continue; }
      gelesen.push({ f, zeilen, art: dateiArt(zeilen, f.name) });
    }
    if (fehler.length) alert('Nicht lesbar:\n' + fehler.join('\n'));
    gelesen.sort((a, b) => (a.art === 'wahl' ? 0 : 1) - (b.art === 'wahl' ? 0 : 1)); // Wahlen zuerst, dann die Listen zuordnen
    const wahl = [], listen = [];
    for (const g of gelesen) {
      const meta = rundeAusDatei(g.f.name, S.runden.length + wahl.length);
      const z = await zuordnungDialog(g.art, g.f.name, g.zeilen, meta);
      if (!z) continue;
      (z.art === 'wahl' ? wahl : listen).push({ zeilen: g.zeilen, z, meta });
    }
    if (wahl.length) await wahlUebernehmen(wahl);
    for (const x of listen) await dialogZeigen(leserAuswerten(x.zeilen, x.z));
  }
  async function wahlUebernehmen(liste) {
    const ok = [];
    liste.forEach(x => ok.push(...wahlAuswerten(x.zeilen, x.z, x.meta)));
    if (!ok.length) return;
    const unklar = [].concat(...ok.map(p => p.unklar || []));
    if (unklar.length) alert('Diese Partner/Freunde wurden in der Datei nicht eindeutig gefunden (bitte bei Bedarf in den Rohdaten über ✎ eintragen):\n\n' + unklar.slice(0, 25).join('\n') + (unklar.length > 25 ? '\n… und ' + (unklar.length - 25) + ' weitere' : ''));
    const gleich = p => r => r.datei === p.meta.datei && (r.teil || 0) === p.meta.teil;
    const neu = ok.filter(p => !S.runden.some(gleich(p)));
    const wieder = ok.filter(p => S.runden.some(gleich(p)));
    let frage = '';
    if (wieder.length) frage += 'Diese ' + BG().runden + ' werden neu eingelesen (gleiche Datei):\n  ' + wieder.map(p => p.meta.datei + (p.meta.teil ? ' – ' + p.meta.name : '')).join('\n  ') + '\nIn der App eingetragene Nachmeldungen bleiben erhalten.\n\n';
    if (S.plan) frage += 'Die Gruppen müssen danach neu gebildet werden.\n\n';
    if (frage && !confirm(frage + 'Fortfahren?')) return;
    ok.forEach(rundeEinlesen);
    ok.forEach(p => Object.assign(leitungAusWahl, p.leitungen || {}));
    const lNamen = [...new Set(Object.values(leitungAusWahl))];
    abschliessen();
    const doppelt = [];
    lNamen.forEach(n => n.split(/\s+und\s+/).forEach(t => { const s = auchSchueler(t); if (s) doppelt.push(t + ' (' + s.klasse + ')'); }));
    if (doppelt.length) alert('Achtung: Diese ' + BG().leitungen + ' stehen auch als SuS in der Wahl: ' + doppelt.join(', ') + '.\nBitte prüfen – ggf. in den Rohdaten über ✎ entfernen.');
    toast((neu.length ? neu.length + ' ' + (neu.length === 1 ? BG().runde : BG().runden) + ' ergänzt' : '') + (neu.length && wieder.length ? ', ' : '') + (wieder.length ? wieder.length + ' neu eingelesen' : '') +
      ' – jetzt ' + S.runden.length + ' ' + (S.runden.length === 1 ? BG().runde : BG().runden) + ', ' + S.schueler.length + ' SuS.');
  }

  // Eine Runde in den Zustand übernehmen: neue Runde anlegen oder gleiche Datei ersetzen
  function rundeEinlesen(p) {
    let R = S.runden.find(r => r.datei === p.meta.datei && (r.teil || 0) === p.meta.teil);
    if (!R) {
      const nr = S.runden.reduce((m, r) => Math.max(m, parseInt(r.id.slice(1), 10) || 0), 0) + 1;
      R = { id: 'r' + nr, name: p.meta.name, zeit: p.meta.zeit, start: p.meta.start, datei: p.meta.datei, teil: p.meta.teil };
      if (S.runden.some(r => r.name === R.name)) R.name = BG().runde + ' ' + (S.runden.length + 1);
      S.runden.push(R);
      S.schueler.forEach(s => { s.wuensche[R.id] = []; s.herkunft[R.id] = 'fehlt'; s.teilnahme[R.id] = !!S.einst.alleRunden; });
    } else {
      if (p.meta.name && !S.runden.some(r => r !== R && r.name === p.meta.name)) R.name = p.meta.name;
      R.zeit = p.meta.zeit; R.start = p.meta.start;
    }
    const r = R.id;
    if (p.nW > (S.nW || 0)) { S.nW = p.nW; punkteAnpassen(); }
    Object.values(p.buecher).forEach(b => { if (!S.buecher[b.id]) S.buecher[b.id] = b; else if (!S.buecher[b.id].roh) S.buecher[b.id].roh = b.roh; });
    const imFile = new Set();
    p.eintraege.forEach(e => {
      let s = kind(e.id);
      if (!s) {
        s = { id: e.id, vorname: e.vn, nachname: e.nn, klasse: e.kl, herkunft: {}, wuensche: {}, teilnahme: {} };
        S.runden.forEach(x => { s.wuensche[x.id] = []; s.herkunft[x.id] = 'fehlt'; s.teilnahme[x.id] = !!S.einst.alleRunden; });
        S.schueler.push(s);
      }
      s.wuensche[r] = e.w; s.herkunft[r] = e.herkunft; s.teilnahme[r] = true; delete s.app;
      ['mit', 'ohne'].forEach(art => { if (e[art] && e[art].length) s[art] = [...new Set((s[art] || []).concat(e[art]))]; });
      imFile.add(e.id);
    });
    // Kinder, die nicht in der Datei stehen: in der App nachgemeldete behalten ihre Angaben, alle anderen "ohne Wahl"
    S.schueler.forEach(s => {
      if (imFile.has(s.id) || (s.app && s.herkunft[r] && s.herkunft[r] !== 'fehlt')) return;
      s.wuensche[r] = []; s.herkunft[r] = 'fehlt'; s.teilnahme[r] = !!S.einst.alleRunden;
    });
    // nur noch "fehlt" in allen Runden und nicht in der App eingetragen → entfernen
    S.schueler = S.schueler.filter(s => s.app || S.runden.some(x => s.herkunft[x.id] && s.herkunft[x.id] !== 'fehlt'));
    // feste Zuordnungen dieser Runde: Vorgaben aus der Datei, eigene (manuelle) behalten
    const alt = (S.fix || {})[r] || {};
    S.fix = S.fix || {};
    S.fix[r] = {};
    p.eintraege.forEach(e => { if (e.vorgabe) S.fix[r][e.id] = { buch: e.vorgabe, quelle: 'Vorgabe' }; });
    Object.keys(alt).forEach(sid => { if (alt[sid].quelle === 'manuell' && kind(sid)) S.fix[r][sid] = alt[sid]; });
    if (p.meta.datum && (S.titel === BG().titel || !S.titel)) S.titel = BG().titel + ' ' + p.meta.datum;
  }

  let leitungAusWahl = {}; // Angebot → Leitung, aus der Wahldatei erkannt (wird in abschliessen eingetragen)
  // Nach dem Einlesen: Runden nach Uhrzeit sortieren, Angebote und Leitungen abgleichen, alte Gruppen verwerfen
  function abschliessen() {
    S.runden.forEach(r => { if (r.start === undefined) r.start = rundeAusDatei(r.datei || '', 0).start; });
    S.runden.sort((a, b) => a.start - b.start || de(a.datei, b.datei) || (a.teil || 0) - (b.teil || 0));
    const genutzt = new Set();
    S.schueler.forEach(s => S.runden.forEach(r => (s.wuensche[r.id] || []).forEach(b => genutzt.add(b))));
    S.runden.forEach(r => Object.values(S.fix[r.id] || {}).forEach(f => genutzt.add(f.buch)));
    const B = S.buecher;
    // Angebote, die vorher aus einer Liste der Leitungen angelegt wurden, den gewählten Angeboten zuordnen
    const ausListe = Object.keys(B).filter(id => B[id].ausListe && !genutzt.has(id));
    if (ausListe.length) {
      const neu = [...genutzt].filter(id => B[id] && !B[id].ausListe && !S.leser.some(L => L.buch === id));
      const paare = [];
      ausListe.forEach(a => neu.forEach(id => { const w = Math.max(aehnlich(B[a].titel, B[id].titel), aehnlich(B[a].titel, B[id].roh || '')); if (w >= 0.5) paare.push({ a, id, w }); }));
      paare.sort((x, y) => y.w - x.w);
      const fertigA = {}, fertigB = {};
      paare.forEach(p => {
        if (fertigA[p.a] || fertigB[p.id]) return;
        fertigA[p.a] = fertigB[p.id] = true;
        S.leser.forEach(L => { if (L.buch === p.a) { L.buch = p.id; if (L.id === 'L' + p.a) L.id = 'L' + p.id; } });
        B[p.id].titel = B[p.a].titel;
        delete B[p.a];
      });
    }
    Object.keys(B).forEach(id => { if (B[id].ausListe && genutzt.has(id)) delete B[id].ausListe; });
    S.leser.forEach(L => { if (L.buch && B[L.buch] && B[L.buch].ausListe) genutzt.add(L.buch); }); // Angebote aus der Liste (noch ohne Wahl) bleiben sichtbar
    S.leser.forEach(L => { if (L.laeuftRoh && S.runden.length) { const v = laeuftAus(L.laeuftRoh); if (v) L.laeuft = v; delete L.laeuftRoh; } });
    S.leser.forEach(L => { if (L.ortRoh && S.runden.length) Object.entries(L.ortRoh).forEach(([kk, v]) => { const i = kk.indexOf(':'); ortRSetzen(L, kk.slice(0, i), kk.slice(i + 1), v); }); });
    S.buchReihe = [...genutzt].filter(id => B[id]).sort((a, b) => (B[a].nr === '' ? 999 : B[a].nr) - (B[b].nr === '' ? 999 : B[b].nr) || de(a, b));
    S.buchReihe.forEach(id => { if (!S.leser.some(L => L.buch === id)) S.leser.push({ id: 'L' + id, name: '', raum: '', buch: id, modus: {} }); });
    // Leitungen, die in der Wahldatei standen (im Titel oder in einer eigenen Spalte)
    Object.keys(leitungAusWahl).forEach(id => { const L = S.leser.find(x => x.buch === id); if (L && !L.name) L.name = leitungAusWahl[id]; });
    leitungAusWahl = {};
    const pos = id => { const i = S.buchReihe.indexOf(id); return i < 0 ? 9999 : i; };
    S.leser.sort((a, b) => (a.buch ? pos(a.buch) : 10000) - (b.buch ? pos(b.buch) : 10000));
    S.plan = null; S.veraltet = false;
    speichern(); alles();
  }

  /* ================= Leitungen aus eigener Datei (Word, Excel oder CSV) ================= */
  const STOPP = new Set(['die', 'der', 'das', 'den', 'dem', 'und', 'ein', 'eine', 'the', 'u', 'd', 'ist', 'von', 'im', 'in', 'zu', 'mit']);
  function woerter(t) {
    return norm(t).toLowerCase().replace(/\?{2,}/g, ' fragezeichen ').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .split(/[^a-z0-9]+/).filter(w => w && !STOPP.has(w));
  }
  function aehnlich(a, b) {
    const A = woerter(a), B = woerter(b);
    if (!A.length || !B.length) return 0;
    const passt = (x, y) => x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
    const treffer = A.filter(x => B.some(y => passt(x, y))).length;
    return treffer / Math.min(A.length, B.length) + 0.1 * treffer / Math.max(A.length, B.length);
  }
  async function leserDatei(f) {
    if (/\.xls$/i.test(f.name)) { alert(XLS_HINWEIS); return; }
    let zeilen;
    try { zeilen = await tabelleLesen(f); }
    catch (e) { alert('Die Datei konnte nicht gelesen werden (' + e.message + ').\nBitte eine Word-Datei (.docx) mit Tabelle, eine Excel-Datei (.xlsx) oder eine CSV-Datei wählen.'); return; }
    if (!zeilen.length) { alert('In der Datei wurde keine Tabelle gefunden.'); return; }
    const z = await zuordnungDialog('leitung', f.name, zeilen, rundeAusDatei(f.name, S.runden.length));
    if (!z) return;
    if (z.art === 'wahl') { await wahlUebernehmen([{ zeilen, z, meta: z.meta }]); return; }
    await dialogZeigen(leserAuswerten(zeilen, z));
  }
  // „Läuft über“ aus einer Zelle: leer/einzeln → null · „alle“/„durchgehend“ → 'alle' · „1-2“, „1,3“, „Tag 2–3“ → Runden-IDs
  function laeuftAus(t) {
    t = norm(t).toLowerCase();
    if (!t || /einzeln|jede/.test(t)) return null;
    if (/alle|durchgehend|gesamt/.test(t)) return 'alle';
    const nr = new Set();
    (t.match(/\d+\s*[-–]\s*\d+|\d+/g) || []).forEach(x => {
      const m = x.match(/(\d+)\s*[-–]\s*(\d+)/);
      if (m) { for (let i = +m[1]; i <= +m[2] && i < 50; i++) nr.add(i); } else nr.add(+x);
    });
    const ids = [...nr].sort((a, b) => a - b).map(i => S.runden[i - 1] && S.runden[i - 1].id).filter(Boolean);
    return ids.length ? ids : null;
  }
  function laeuftTxt(L) {
    if (!L.laeuft) return '';
    if (L.laeuft === 'alle') return 'alle';
    const nr = L.laeuft.map(id => S.runden.findIndex(r => r.id === id) + 1).filter(x => x > 0).sort((a, b) => a - b);
    const teile = []; let i = 0;
    while (i < nr.length) { let j = i; while (j + 1 < nr.length && nr[j + 1] === nr[j] + 1) j++; teile.push(j > i ? nr[i] + '-' + nr[j] : String(nr[i])); i = j + 1; }
    return teile.join(',');
  }
  // gleicher Name wie ein Kind aus der Wahl? (Warnung: Leitung steht evtl. in der Schülerliste)
  function auchSchueler(name) {
    const n = norm(String(name || '').replace(/^(frau|herr|hr\.?|fr\.?|dr\.?)\s+/i, '')).toLowerCase();
    if (!n || !n.includes(' ') && !n.includes(',')) return null;
    return S.schueler.find(s => [s.vorname + ' ' + s.nachname, s.nachname + ', ' + s.vorname, s.nachname + ' ' + s.vorname].some(x => x.toLowerCase() === n)) || null;
  }
  function leserAuswerten(zeilen, z) {
    const c = rolle => z.rollen.indexOf(rolle);
    const cN = c('leitung'), cB = c('angebot'), cR = c('raum'), cMax = c('max'), cMin = c('min'), cZ = c('ziel'), cL = c('laeuft'), cH = c('hinweis');
    const zelle = (zl, i) => i >= 0 ? norm(String(zl[i] || '').replace(/\n/g, ' ')) : '';
    const zahl = (zl, i) => { const v = parseInt(zelle(zl, i), 10); return v > 0 ? v : ''; };
    const eintraege = [];
    const ohneWahl = !S.buchReihe.length; // noch keine Wahl geladen: die Liste legt die Angebote an
    zeilen.slice(z.kopf + 1).forEach(zl => {
      const name = zelle(zl, cN), raum = zelle(zl, cR);
      const lt = cL >= 0 ? zelle(zl, cL) : null;
      const extra = { max: cMax >= 0 ? plaetzeAus(zelle(zl, cMax)) : '', hinweis: zelle(zl, cH), min: zahl(zl, cMin), ziel: zelle(zl, cZ), laeuft: lt === null ? undefined : (laeuftAus(lt) || ''), laeuftRoh: lt, jeRunde: {} };
      z.rollen.forEach((ro, i) => { const m = ro.match(/^(ortR|hwR):(.+)$/); if (m && zelle(zl, i)) (extra.jeRunde[m[1]] = extra.jeRunde[m[1]] || {})[m[2]] = zelle(zl, i); });
      const titel = cB >= 0 ? String(zl[cB] || '').split('\n').map(norm).filter(Boolean) : [];
      if (!name && !titel.length) return;
      if (!titel.length) eintraege.push(Object.assign({ name, raum, titel: '' }, extra));
      titel.forEach(t => eintraege.push(Object.assign({ name, raum, titel: t }, extra)));
    });
    // Titel den Angeboten aus der Wahl zuordnen (ähnlichste zuerst)
    const paare = [];
    eintraege.forEach((e, i) => { if (e.titel) S.buchReihe.forEach(id => { const w = Math.max(aehnlich(e.titel, buch(id).titel), aehnlich(e.titel, buch(id).roh || '')); if (w >= 0.5) paare.push({ i, id, w }); }); });
    paare.sort((a, b) => b.w - a.w);
    const zuE = {}, zuB = {};
    paare.forEach(p => { if (zuE[p.i] === undefined && !zuB[p.id]) { zuE[p.i] = p.id; zuB[p.id] = true; } });
    const extraSetzen = (L, e) => {
      ['max', 'min', 'ziel', 'hinweis'].forEach(k => { if (e[k] !== '' && e[k] !== undefined) L[k] = e[k]; });
      Object.keys(e.jeRunde || {}).forEach(k => Object.keys(e.jeRunde[k]).forEach(sk => ortRSetzen(L, k, sk, e.jeRunde[k][sk])));
      if (e.laeuftRoh !== null && e.laeuftRoh !== undefined) {
        delete L.laeuftRoh;
        if (e.laeuft) L.laeuft = e.laeuft; else delete L.laeuft;
        // Runden noch unbekannt (Liste vor der Wahl geladen): Text merken, beim Einlesen der Wahl auflösen
        if (!S.runden.length && /\d/.test(e.laeuftRoh)) L.laeuftRoh = e.laeuftRoh;
      }
    };
    // übernehmen
    const bericht = [];
    const B = BG();
    S.leser = S.leser.filter(L => L.buch || L.name); // leere Zusatz-Zeilen weg
    eintraege.forEach((e, i) => {
      let id = zuE[i];
      if (!id && e.titel && ohneWahl) { // Angebot aus der Liste anlegen; die Wahl wird später zugeordnet
        const b = buchAus(e.titel);
        if (!S.buecher[b.id]) S.buecher[b.id] = Object.assign(b, { ausListe: true });
        if (!S.buchReihe.includes(b.id)) S.buchReihe.push(b.id);
        if (!S.leser.some(L => L.buch === b.id)) S.leser.push({ id: 'L' + b.id, name: '', raum: '', buch: b.id, modus: {} });
        id = b.id; zuB[id] = true;
      }
      const zus = [e.max ? (e.max === 'unbegrenzt' ? 'Plätze unbegrenzt' : e.max + ' Plätze') : '', e.min ? 'mind. ' + e.min : '', e.ziel ? 'für ' + e.ziel : '',
        ...['ortR', 'hwR'].flatMap(k => Object.entries((e.jeRunde || {})[k] || {}).map(([sk, v]) => '📍 ' + (/^\d+$/.test(sk) ? (S.runden[+sk - 1] ? S.runden[+sk - 1].name : B.runde + ' ' + sk) : sk) + ': ' + v))].filter(Boolean).join(', ');
      if (id) {
        const L = S.leser.find(x => x.buch === id);
        L.name = e.name; L.raum = e.raum; extraSetzen(L, e);
        bericht.push('<tr><td>' + esc(e.name) + '</td><td>' + esc(e.titel) + '</td><td>→ ' + esc(buchKurz(id)) + '</td><td>' + esc(e.raum) + (zus ? '<br><span class="leise">' + esc(zus) + '</span>' : '') + '</td></tr>');
        S.buecher[id].titel = e.titel;
      } else {
        let L = S.leser.find(x => !x.buch && x.name === e.name);
        if (!L) { L = { id: 'X' + Math.random().toString(36).slice(2, 8), name: e.name, raum: e.raum, buch: null, modus: {} }; S.leser.push(L); }
        extraSetzen(L, e);
        const ohneTxt = LA() ? (e.titel ? 'nicht gewählt → liest eine Kopie, falls nötig' : 'ohne eigenes Buch') : (e.titel ? 'nicht gewählt → übernimmt bei Bedarf eine ' + B.kopie : 'ohne ' + ar('eigenes') + ' ' + B.angebot);
        bericht.push('<tr><td>' + esc(e.name) + '</td><td>' + esc(e.titel || '–') + '</td><td class="leise">' + esc(ohneTxt) + '</td><td>' + esc(e.raum) + '</td></tr>');
      }
    });
    const ohne = S.buchReihe.filter(id => !zuB[id] && !S.leser.some(L => L.buch === id && L.name));
    geaendert(true); alles();
    let h = '<h3>' + esc(B.leitungen) + ' übernommen</h3><p class="leise" style="margin-top:0">Bitte kurz prüfen, ob ' + (LA() ? 'jedes Buch' : 'alles') + ' richtig zugeordnet ist. Die Titel aus der Datei werden übernommen.</p><div style="max-height:55vh;overflow:auto"><table><thead><tr><th>' + esc(LA() ? 'Lesekraft' : B.leitung) + '</th><th>' + esc(B.angebot) + ' laut Datei</th><th>' + esc(B.angebot) + ' aus der Wahl</th><th>' + raumKopf() + '</th></tr></thead><tbody>' + bericht.join('') + '</tbody></table></div>';
    if (ohne.length) h += '<p style="color:var(--rot)">Ohne ' + esc(LA() ? 'Lesekraft' : B.leitung) + ': ' + ohne.map(id => esc(buchKurz(id))).join(', ') + ' – bitte in der Tabelle eintragen.</p>';
    const doppelt = [...new Set(eintraege.map(e => e.name).filter(Boolean))].map(n => [n, auchSchueler(n)]).filter(x => x[1]);
    if (doppelt.length) h += '<p style="color:var(--rot)">⚠️ Achtung: ' + doppelt.map(([n, s]) => '„' + esc(n) + '“ steht auch als ' + (LA() ? 'Kind' : 'Schüler:in') + ' in der Wahl (' + esc(s.klasse) + ')').join('; ') + '. Bitte prüfen, ob die Wahldatei Leitungen enthält – ggf. in den Rohdaten über ✎ entfernen.</p>';
    if (ohneWahl && eintraege.some(e => e.titel)) h += '<p class="leise">Die ' + esc(B.angebote) + ' wurden aus der Liste angelegt. Sobald die Wahl geladen ist, ordnet die App sie den gewählten ' + esc(B.angebote) + 'n zu.</p>';
    if (new Set(eintraege.filter(e => e.name).map(e => e.name)).size < eintraege.filter(e => e.name).length)
      h += '<p class="leise">' + (LA() ? 'Wer mehrere Bücher hat, liest pro Runde nur eines – die App wählt das gefragtere.' : 'Wer mehrere ' + esc(B.angebote) + ' hat, leitet je ' + esc(B.runde) + ' nur eine Gruppe – die App wählt die gefragtere.') + '</p>';
    h += '<div class="dlgknoepfe"><button class="haupt" value="ok">OK</button></div>';
    return h;
  }
  function leserCsv() {
    const B = BG();
    const z = [[B.leitungen, B.angebot, 'Raum/Ort', 'Plätze', 'Mindestzahl', 'Zielgruppe', 'Läuft über', 'Treffpunkt/Hinweis']];
    // Ort / Treffpunkt je Runde nur, wenn irgendwo benutzt: „Raum/Ort Tag 2 (Exkursionstag)“
    const extra = [];
    S.runden.forEach((r, i) => ['ortR', 'hwR'].forEach(k => {
      if (!S.leser.some(L => eigenR(L, k, r.id))) return;
      const nr = B.runde + ' ' + (i + 1);
      extra.push({ k, r: r.id, kopf: (k === 'ortR' ? 'Raum/Ort ' : 'Treffpunkt/Hinweis ') + nr + (norm(r.name).toLowerCase() !== nr.toLowerCase() ? ' (' + r.name + ')' : '') });
    }));
    z[0].push(...extra.map(x => x.kopf));
    S.leser.forEach(L => z.push([L.name, L.buch ? buch(L.buch).titel : '', L.raum, L.max || '', L.min || '', L.ziel || '', L.buch ? laeuftTxt(L) || L.laeuftRoh || 'einzeln' : '', L.hinweis || ''].concat(extra.map(x => eigenR(L, x.k, x.r) ? norm(L[x.k][x.r]) : ''))));
    download(S.titel + ' - ' + B.leitungen + '.csv', '\uFEFF' + z.map(x => x.map(csvZelle).join(';')).join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
  }

  /* ================= Verteilen ================= */
  function verteilen() {
    if (!S.schueler.length) { toast('Zuerst die Wahldateien laden.'); return; }
    const knopf = $('#btnVerteilen'); if (knopf) { knopf.disabled = true; knopf.textContent = '⏳ rechnet …'; }
    setTimeout(() => {
      const P = { runden: S.runden.map(r => r.id), schueler: S.schueler, leser: S.leser, fix: S.fix, einst: S.einst };
      const t0 = performance.now();
      S.plan = Verteilung.planen(P);
      S.veraltet = false;
      speichern(); alles();
      toast('Gruppen gebildet (Würfel ' + S.einst.seed + ', ' + Math.round(performance.now() - t0) + ' ms).');
    }, 30);
  }

  /* ================= Reiter ================= */
  function zeigeTab(t) {
    $$('.reiter button').forEach(b => b.classList.toggle('aktiv', b.dataset.tab === t));
    $$('.tab').forEach(s => s.classList.toggle('aktiv', s.id === 'tab-' + t));
    location.hash = t;
    window.scrollTo(0, 0);
  }
  $$('.reiter button').forEach(b => b.addEventListener('click', () => zeigeTab(b.dataset.tab)));

  function alles() {
    $('#titel').value = S.titel;
    document.title = S.titel + ' – Wahlplaner';
    $('#symbol').textContent = VORLAGEN[S.vorlage].icon;
    $('[data-tab=leser]').textContent = '2 · Nach ' + BG().leitungenDat;
    renderStart(); renderRoh(); renderLeser(); renderKlassen(); renderBanner();
  }
  function renderBanner() {
    const b = $('#banner');
    if (S.plan && S.veraltet) {
      b.hidden = false;
      b.innerHTML = '⚠️ Seit der letzten Verteilung wurde etwas geändert. Die Listen zeigen noch den alten Stand. <button class="haupt" data-act="verteilen">Gruppen neu bilden</button> <span class="leise">Ihre festgehaltenen Zuordnungen (📌) bleiben.</span>';
    } else b.hidden = true;
  }

  /* ---------- Start ---------- */
  function nachfrage(r) {
    const n = {}, N = nW();
    S.schueler.forEach(s => { if (s.teilnahme[r] === false) return; (s.wuensche[r] || []).forEach((b, i) => { n[b] = n[b] || new Array(N).fill(0); if (i < N) n[b][i]++; }); });
    return n;
  }
  let begriffeOffen = false; // „Wörter anpassen“ bei „Eigene Begriffe“ – standardmäßig zu
  const ortOffen = new Set(); // aufgeklappte „📍 anderer Ort“-Felder (Leitung|Runde)
  // Feld unter der Runden-Auswahl: abweichender Ort / Treffpunkt nur in dieser Runde (leer = allgemeiner Wert)
  function ortRFeld(L, r) {
    const k = L.id + '|' + r.id, B = BG();
    if (!ortAnders(L, r.id) && !ortOffen.has(k))
      return '<button type="button" class="klein ortlink" data-act="ortR" data-id="' + L.id + '" data-r="' + r.id + '" title="' + (LA() ? 'anderer Raum nur für ' + esc(r.name) : 'anderer Ort / Treffpunkt nur für ' + esc(r.name) + ' (z. B. Exkursion)') + '">📍' + (LA() ? '' : ' anderer Ort …') + '</button>';
    const st = (L.raum || (LA() ? 'Raum' : 'Ort')) + ' wie links';
    return '<div class="ortr"><span title="nur in ' + esc(r.name) + '; leer = wie links">📍</span> <input type="text" data-ortr="' + L.id + '" data-rr="' + r.id + '" data-art="ortR" value="' + esc((L.ortR && L.ortR[r.id]) || '') + '" placeholder="' + esc(st) + '" title="' + (LA() ? 'Raum' : 'Raum / Ort') + ' nur in ' + esc(r.name) + ' – leer = ' + esc(st) + '">' +
      (LA() ? '' : '<input type="text" data-ortr="' + L.id + '" data-rr="' + r.id + '" data-art="hwR" value="' + esc((L.hwR && L.hwR[r.id]) || '') + '" placeholder="' + esc(L.hinweis ? 'Hinweis wie links' : 'Treffpunkt / Hinweis') + '" title="Treffpunkt / Hinweis nur in ' + esc(r.name) + ' – leer = wie links">') + '</div>';
  }
  function vorlageHtml() {
    const B = BG();
    let h = '<div class="kasten vorlage"><div class="zeile"><b>Art der Wahl:</b><span class="knopfreihe">';
    Object.keys(VORLAGEN).forEach(k => { h += '<button type="button" data-act="vorlage" data-vorlage="' + k + '"' + (S.vorlage === k ? ' class="aktiv"' : '') + '>' + VORLAGEN[k].icon + ' ' + VORLAGE_NAMEN[k] + '</button>'; });
    h += '</span></div><p class="leise" style="margin:6px 0 0;font-size:13px">Wählen Sie, wofür Sie planen. Die App verwendet dann die Wörter „' + esc(B.angebote) + '“, „' + esc(B.leitungen) + '“ und „' + esc(B.runden) + '“ – gerechnet wird immer gleich. Sie können jederzeit wechseln.</p>';
    if (S.vorlage === 'eigene') {
      h += '<p style="margin:6px 0 0;font-size:13px">Für andere Anlässe, z. B. Workshop, Werkstatt oder Kursleitung – ändert nur die Wörter, nicht die Rechnung. <a href="#" data-act="begriffeZeigen">' + (begriffeOffen ? '▴ Wörter ausblenden' : '✎ Wörter anpassen') + '</a></p>';
    }
    if (S.vorlage === 'eigene' && begriffeOffen) {
      const f = (k, t, w) => '<label>' + t + '<input type="text" data-begriff="' + k + '" value="' + esc(B[k]) + '"' + (w ? ' style="width:' + w + 'px"' : '') + '></label>';
      h += '<div class="begriffe">' + f('angebot', 'Angebot (Einzahl)') + f('angebote', 'Mehrzahl') +
        '<label>Artikel<select data-begriff="genus"><option value="n"' + (B.genus === 'n' ? ' selected' : '') + '>das</option><option value="m"' + (B.genus === 'm' ? ' selected' : '') + '>der</option><option value="f"' + (B.genus === 'f' ? ' selected' : '') + '>die</option></select></label>' +
        f('leitung', 'Leitung (Einzahl)') + f('leitungen', 'Mehrzahl') + f('leitungenDat', '„Nach …“ (Reiter)') + f('runde', 'Runde (Einzahl)') + f('runden', 'Mehrzahl') + f('kopie', 'Zusätzliche Gruppe heißt') + '</div>';
    }
    return h + '</div>';
  }
  function renderStart() {
    const el = $('#tab-start');
    const B = BG();
    const hatDaten = S.schueler.length > 0;
    let h = vorlageHtml();
    // 1 Daten
    const letzt = !hatDaten && letztesProjekt();
    if (letzt) h += '<div class="kasten" style="background:var(--akzent2)"><div class="zeile"><span>Zuletzt bearbeitet: <b>' + esc(letzt.titel) + '</b> (' + letzt.schueler.length + ' SuS' + (letzt.plan ? ', Gruppen gebildet' : '') + ')</span><span class="abstand"></span><button class="haupt" data-act="fortsetzen">▶ Fortsetzen</button><button class="gefahr" data-act="verwerfen">Verwerfen</button></div></div>';
    h += '<div class="kasten"><h2><span class="nr">1</span>Dateien laden</h2>';
    h += '<div class="ablage gross" id="ablage"><div style="font-size:30px;line-height:1">📂</div><b style="font-size:17px">Dateien hierher ziehen</b> <span>(Wahlen der SuS und/oder eine Liste mit ' + esc(B.leitungenDat) + ') – CSV, Excel oder Word</span>' +
      '<br><button type="button" class="haupt" data-act="dateiWaehlen" style="margin:8px 0">Dateien auswählen …</button>' +
      '<br><span class="leise">Mehrere Dateien auf einmal, in beliebiger Reihenfolge – z. B. der Export aus IServ „Kurswahlen“ (eine Datei je ' + esc(B.runde) + ' oder eine für alle) und eine Word-Tabelle mit ' + esc(B.leitungenDat) + ', ' + esc(B.angebote) + ' und Räumen. Die App erkennt, was in welcher Datei steht; in einem Fenster prüfen Sie kurz die Spalten.</span>' +
      '<input type="file" id="dateiCsv" accept=".csv,.txt,.xlsx,.xls,.docx" multiple hidden></div>';
    if (hatDaten) {
      h += '<div class="runden">';
      S.runden.forEach(r => {
        const teil = S.schueler.filter(s => s.teilnahme[r.id] !== false);
        const z = k => teil.filter(s => s.herkunft[r.id] === k).length;
        h += '<div class="runde"><div class="zeile"><input type="text" data-runde="' + r.id + '" data-feld="name" value="' + esc(r.name) + '" style="flex:1;font-weight:700"><input type="text" data-runde="' + r.id + '" data-feld="zeit" value="' + esc(r.zeit) + '" style="width:120px" placeholder="18:00–18:30"></div>';
        h += '<div class="leise" style="font-size:12px">' + esc(r.datei) + (r.teil ? ' (Teil ' + r.teil + ')' : '') + '</div><div class="zahlen"><span class="chip b">' + teil.length + ' SuS</span><span class="chip g">' + z('Wahl') + ' mit Wahl</span>' +
          (z('Nachmeldung') ? '<span class="chip y">' + z('Nachmeldung') + ' Nachmeldung</span>' : '') +
          (z('ohne Wahl') + z('fehlt') ? '<span class="chip l">' + (z('ohne Wahl') + z('fehlt')) + ' ohne Wahl</span>' : '') + '</div></div>';
      });
      h += '</div><p class="leise" style="margin:10px 0 0">Nachmeldungen und Änderungen: Reiter <b>1 · Rohdaten</b>. <button class="klein gefahr" data-act="allesLoeschen">Alles löschen / neues Jahr</button></p>';
    }
    else h += '<p class="leise" style="margin:10px 0 0">Noch keine Wahlen geladen. Alles Weitere unten können Sie schon jetzt einstellen.</p>';
    h += '</div>';

    // 2 Einstellungen
    const e = S.einst, rg = Verteilung.regeln(e), N = nW();
    h += '<div class="kasten"><h2><span class="nr">2</span>Einstellungen</h2><div class="einst">';
    h += '<label><b>Höchstzahl je Gruppe</b><input type="number" min="1" max="999" data-einst="max" value="' + e.max + '"><small>Gilt für alle, wenn beim ' + esc(B.angebot) + ' nichts steht. ' + (LA() ? 'So viele Kinder hören höchstens bei einer Lesekraft zu.' : 'So viele SuS kommen höchstens in eine Gruppe.') + ' Eigene Zahl oder ∞ (unbegrenzt) je ' + esc(B.angebot) + ' in Schritt 3, z. B. 16 im Technikraum.</small><button type="button" data-act="zuPlaetzen" style="align-self:flex-start;margin-top:4px">↓ Plätze je ' + esc(B.angebot) + ' festlegen</button></label>';
    h += '<label><b>Mindestzahl je Gruppe</b><input type="number" min="1" max="999" data-einst="min" value="' + e.min + '"><small>' +
      (LA() ? 'Weniger Kinder → das Buch fällt aus. Die Lesekraft liest dann eine Kopie eines beliebten Buches.' : 'Weniger SuS → ' + ar('der') + ' ' + esc(B.angebot) + ' fällt aus. Die Leitung übernimmt dann bei Bedarf eine zusätzliche Gruppe („' + esc(B.kopie) + '“) eines gefragten Angebots.') +
      (rg.aufloesen ? '' : ' <b>Zurzeit aus</b> (Regel „Zu kleine Gruppen auflösen“).') + '</small></label>';
    // Würfel: nur der Knopf ist sichtbar; die Losnummer steht klein dabei und lässt sich bei Bedarf eingeben (um eine frühere Einteilung genau wiederherzustellen)
    h += '<div class="feld"><b>Zufall bei Gleichstand</b>' +
      '<small>Passen mehrere gleich gut, entscheidet das Los. Gefällt eine Einteilung nicht: unten in Schritt 4 „🎲 Neu bilden“. Aktuelle Losnummer: <b>' + e.seed + '</b></small>' +
      '<details class="losnr"><summary>Frühere Einteilung wiederherstellen …</summary><small>Mit derselben Losnummer und denselben Daten kommt genau dieselbe Einteilung heraus.</small><input type="number" data-einst="seed" value="' + e.seed + '" style="width:110px" aria-label="Losnummer"></details></div>';
    h += '<div class="feld"><b>Punkte je Wunsch</b><span class="zeile" style="gap:6px"><input type="text" data-einst="punkte" value="' + esc(e.punkte.slice(0, N).join(', ')) + '" style="width:140px" title="1. Wunsch, 2. Wunsch, … – durch Komma getrennt"> keiner erfüllt: <input type="number" min="0" data-einst="notloesung" value="' + e.notloesung + '" style="width:60px"></span>' +
      '<small>' + e.punkte.slice(0, N).map((p, i) => (i + 1) + '. Wunsch ' + p).join(' · ') + ' · keiner ' + e.notloesung + '. Weniger Punkte = besser. Die Punkte ' + (LA() ? 'eines Kindes' : 'je Person') + ' über alle ' + esc(B.runden) + ' werden quadriert: ' + (LA() ? 'Wer in einer Runde Pech hat, wird in der anderen bevorzugt.' : 'Wer einmal Pech hat, wird beim nächsten Mal bevorzugt.') + '</small></div>';
    const haken = (k, an, t, tip) => '<label class="haken" title="' + esc(tip || '') + '"><input type="checkbox" data-regel="' + k + '"' + (an ? ' checked' : '') + '> ' + t + '</label>';
    h += '<div class="feld regeln"><b>Regeln</b>' +
      haken('keinDoppelt', rg.keinDoppelt, 'Kein ' + esc(B.angebot) + ' doppelt über die ' + esc(B.runden), 'Niemand bekommt ' + ar('dasselbe') + ' ' + B.angebot + ' zweimal.') +
      haken('kopien', rg.kopien, (LA() ? 'Kopien' : 'Zusätzliche Gruppen („' + esc(B.kopie) + '“)') + ' bei großer Nachfrage', 'Freie ' + B.leitungen + ' übernehmen ' + ar('einen') + ' gefragte' + (BG().genus === 'm' ? 'n' : (BG().genus === 'f' ? '' : 's')) + ' ' + B.angebot + ' zusätzlich.') +
      haken('aufloesen', rg.aufloesen, 'Zu kleine Gruppen auflösen', 'Gruppen unter der Mindestzahl fallen aus; die SuS werden neu verteilt.') +
      haken('notplatz', rg.notplatz, 'Notplatz: Fehlen Plätze, bekommt eine Gruppe 1 Person mehr', 'Die Höchstzahl bleibt; nur wenn sonst jemand gar keinen Platz hätte, bekommen einzelne Gruppen eine Person mehr. Aus: Wer nicht passt, bleibt ohne Platz.') +
      '<label class="haken"><input type="checkbox" data-einst="alleRunden"' + (e.alleRunden ? ' checked' : '') + '> ' + (LA() ? 'Alle SuS nehmen an allen Runden teil' : 'Alle SuS nehmen überall teil (alle ' + esc(B.runden) + ')') + '</label>' +
      '<small>' + (LA() ? 'Wer in einer Runde nicht gewählt hat, wird dort' : 'Wer nicht gewählt hat, wird') + ' in eine Gruppe mit freien Plätzen gesetzt.</small></div>';
    const mi = e.mischen || {}, sel = (k, wert, opts) => '<select data-weich="' + k + '">' + opts.map(([v, t]) => '<option value="' + v + '"' + (v === wert ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
    const paare = freundPaare();
    h += '<div class="feld"><b>Gruppen mischen</b><span class="zeile" style="gap:6px">' + sel('mischArt', mi.art || 'aus', [['aus', 'aus'], ['klasse', 'nach Klassen'], ['jahrgang', 'nach Jahrgängen']]) +
      (mi.art && mi.art !== 'aus' ? sel('mischStaerke', mi.staerke || 'leicht', [['leicht', 'leicht'], ['stark', 'stark']]) : '') + '</span>' +
      '<small>Möglichst viele Klassen bzw. Jahrgänge in jeder Gruppe. Die Wünsche gehen immer vor: Das Mischen entscheidet nur zwischen gleich guten Verteilungen.</small></div>';
    h += '<div class="feld"><b>Freunde / Partner</b><span class="zeile" style="gap:6px">' + sel('freunde', e.freunde || 'leicht', [['aus', 'nicht beachten'], ['leicht', 'leicht beachten'], ['stark', 'stark beachten']]) + '</span>' +
      '<small>' + (paare.mit + paare.ohne ? paare.mit + ' × „zusammen mit“, ' + paare.ohne + ' × „nicht zusammen mit“ eingetragen. ' : 'Noch keine eingetragen – im Reiter 1 · Rohdaten über ✎ oder per Spalte in der Wahldatei. ') +
      'Leicht: nur, wenn kein Wunsch schlechter wird. Stark: dafür darf auch einmal ein schlechterer Wunsch kommen. Fest zusammen: von Hand zuteilen (📌).</small></div>';
    h += '</div></div>';

    // 3 Angebote & Leitungen
    const nf = {}; S.runden.forEach(r => { nf[r.id] = nachfrage(r.id); });
    h += '<div class="kasten" id="schritt3"><div class="zeile"><h2 style="margin:0"><span class="nr">3</span>' + esc(B.angebote) + ' &amp; ' + esc(B.leitungen) + '</h2><span class="abstand"></span>' +
      '<button class="haupt" data-act="leserLaden" title="Word-Datei (Tabelle), Excel-Datei oder CSV mit den Spalten ' + esc(B.leitungen) + ' / ' + esc(B.angebot) + ' / Raum (optional Plätze, Zielgruppe)">📄 ' + esc(B.leitungen) + ' aus Datei laden</button>' +
      '<button data-act="leserCsv" title="' + esc(B.leitungen) + ', ' + esc(B.angebote) + ', Räume, Plätze und Zielgruppen als eigene Datei sichern (für nächstes Mal)">⬇ als CSV sichern</button><input type="file" id="dateiLeser" accept=".docx,.csv,.txt,.xlsx,.xls" hidden></div>';
    h += '<p class="leise">' + (LA()
      ? 'Die Bücher stammen aus der Wahl. Lesekraft und Raum aus einer Datei laden (Word-Tabelle, Excel oder CSV: Vorlesende · Buch · Raum) oder hier eintragen. „Automatisch“ heißt: Das eigene Buch wird gelesen, wenn genug Kinder kommen – sonst eine Kopie eines überbuchten Buches.'
      : 'Die ' + esc(B.angebote) + ' stammen aus der Wahl. ' + esc(B.leitung) + ' und Raum aus einer Datei laden (Word-Tabelle, Excel oder CSV) oder hier eintragen. „Automatisch“ heißt: ' + gross(ar('der')) + ' eigene ' + esc(B.angebot) + ' findet statt, wenn genug SuS kommen – sonst übernimmt die Leitung bei Bedarf eine ' + esc(B.kopie) + ' eines überbuchten Angebots.') +
      ' <b>Plätze</b>, <b>Mind.</b> und <b>Zielgruppe</b> gelten nur für diese Zeile (leer = Einstellung oben / alle). Zielgruppe: z. B. „5, 6“ = Jahrgänge, „7a, 7b“ = Klassen, „8-10“. Zahlen unter „Wünsche“: Anzahl 1./2./3. … Wahl.</p>';
    const mehrR = S.runden.length > 1;
    if (!S.leser.length) {
      // Leerer Zustand: zeigen, was hier später einstellbar ist (v. a. Plätze je Angebot), und Anlegen von Hand erlauben
      const bsp = LA() ? [['Buch A', 'Frau Muster', '12'], ['Buch B', 'Herr Beispiel', '∞'], ['Buch C', '', '']] : [['Technik', 'Herr Muster', '16'], ['Theater', 'Frau Beispiel', '∞'], ['Kochen', '', '']];
      h += '<div class="leerhinweis">Noch keine ' + esc(B.angebote) + ' – sie erscheinen automatisch aus der Wahldatei. Oder laden Sie oben (Schritt 1) eine Liste mit ' + esc(B.leitungenDat) + ', ' + esc(B.angebote) + 'n und Räumen – Word, Excel oder CSV. Sie können ' + esc(B.angebote) + ' auch schon hier von Hand anlegen.' +
        '<p style="margin:10px 0 4px"><b>So sieht es danach aus</b> – je ' + esc(B.angebot) + ' eigene Plätze, Mindestzahl, Zielgruppe und ' + (LA() ? 'Raum' : 'Ort') + ':</p>' +
        '<table class="buecher beispiel"><thead><tr><th>' + esc(B.angebot) + '</th><th>' + esc(B.leitung) + '</th><th>Plätze</th><th></th></tr></thead><tbody>' +
        bsp.map(x => '<tr><td>' + x[0] + '</td><td>' + (x[1] || '<span class="leise">–</span>') + '</td><td><b>' + (x[2] || '<span class="leise">' + e.max + '</span>') + '</b></td><td class="leise">' +
          (x[2] === '∞' ? 'unbegrenzt' : x[2] ? 'eigene Höchstzahl' : 'leer = Einstellung oben (' + e.max + ')') + '</td></tr>').join('') +
        '</tbody></table><p style="margin:10px 0 0"><button type="button" data-act="angebotNeu">+ ' + esc(B.angebot) + ' von Hand anlegen</button></p></div></div>';
    } else {
    if (mehrR) h += '<p class="leise" style="margin-top:-4px"><b>Läuft über:</b> „einzeln je ' + esc(B.runde) + '“ = wie bisher. „durchgehend“ = ' + ar('der') + ' ' + esc(B.angebot) + ' geht über mehrere ' + esc(B.runden) + ': dieselben SuS in allen diesen ' + esc(B.runden) + ' (Wunsch zählt je ' + esc(B.runde) + '), die Leitung ist dort ganz belegt. Nur ein Haken = nur in dieser ' + esc(B.runde) + ' angeboten.</p>';
    h += '<div style="overflow-x:auto"><table class="buecher"><thead><tr><th>Nr</th><th style="min-width:200px">' + esc(B.angebot) + '</th><th style="min-width:150px">' + esc(B.leitung) + '</th><th style="min-width:' + (LA() ? 90 : 170) + 'px">' + raumKopf() + '</th><th style="width:80px" title="leer = wie oben (' + e.max + ') · Zahl = eigene Höchstzahl · ∞ = unbegrenzt">Plätze</th><th style="width:64px" title="Mindestzahl für diese Gruppe (leer = ' + e.min + ')">Mind.</th><th style="width:100px">Zielgruppe</th>' + (mehrR ? '<th style="min-width:130px">Läuft über</th>' : '');
    S.runden.forEach(r => { h += '<th style="min-width:230px">' + esc(rundenLabel(r)) + '</th>'; });
    h += '<th></th></tr></thead><tbody>';
    S.leser.forEach(L => {
      const b = L.buch ? buch(L.buch) : null;
      h += '<tr><td>' + (b ? esc(b.nr) : '+') + '</td>';
      h += '<td class="buch">' + (b ? '<input type="text" data-buchtitel="' + esc(b.id) + '" value="' + esc(b.titel) + '">' : '<span class="leise">' + (LA() ? 'ohne eigenes Buch' : 'ohne ' + ar('eigenes') + ' ' + esc(B.angebot)) + '</span>') + '</td>';
      h += '<td><input type="text" data-leser="' + L.id + '" data-feld="name" value="' + esc(L.name) + '" placeholder="Name"></td>';
      h += '<td><input type="text" data-leser="' + L.id + '" data-feld="raum" value="' + esc(L.raum) + '" placeholder="' + raumKopf() + '">' +
        (LA() ? '' : '<input type="text" class="hinweisfeld" data-leser="' + L.id + '" data-feld="hinweis" value="' + esc(L.hinweis || '') + '" placeholder="Treffpunkt / Hinweis (optional)" title="z. B. „Treffpunkt 7:45 Bushaltestelle, Fahrkarte mitbringen“ – steht auf dem Aushang und den Listen">') + '</td>';
      const unb = L.max === 'unbegrenzt';
      h += '<td class="plaetze"><input type="text" inputmode="numeric" data-leser="' + L.id + '" data-feld="max" value="' + (unb ? '∞' : esc(L.max || '')) + '" placeholder="' + e.max + '" style="width:46px" title="leer = wie oben · Zahl = eigene Höchstzahl · ∞ = unbegrenzt">' +
        '<button type="button" class="klein inf' + (unb ? ' aktiv' : '') + '" data-act="unbegrenzt" data-id="' + L.id + '" title="' + (unb ? 'wieder wie oben' : 'unbegrenzt – keine Höchstzahl') + '">∞</button></td>';
      h += '<td><input type="number" min="1" data-leser="' + L.id + '" data-feld="min" value="' + esc(L.min || '') + '" placeholder="' + e.min + '" style="width:58px"></td>';
      h += '<td><input type="text" data-leser="' + L.id + '" data-feld="ziel" value="' + esc(L.ziel || '') + '" placeholder="alle" style="width:96px" title="z. B. 5, 6 (Jahrgänge) oder 7a, 7b (Klassen); leer = alle"></td>';
      const bl = L.buch ? Verteilung.laeuftUeber(L, S.runden.map(r => r.id)) : null;
      const block = bl && bl.length > 1;
      if (mehrR) {
        h += '<td>';
        if (L.buch) {
          const art = !L.laeuft ? 'einzeln' : (L.laeuft === 'alle' ? 'alle' : 'auswahl');
          h += '<select data-laeuft="' + L.id + '"><option value="einzeln"' + (art === 'einzeln' ? ' selected' : '') + '>einzeln je ' + esc(B.runde) + '</option><option value="alle"' + (art === 'alle' ? ' selected' : '') + '>durchgehend: alle</option><option value="auswahl"' + (art === 'auswahl' ? ' selected' : '') + '>bestimmte ' + esc(B.runden) + ' …</option></select>';
          if (art === 'auswahl') h += '<div class="lrunden">' + S.runden.map(r => '<label title="' + esc(rundenLabel(r)) + '"><input type="checkbox" data-laeuft="' + L.id + '" data-lr="' + r.id + '"' + (L.laeuft.includes(r.id) ? ' checked' : '') + '>' + esc(r.name) + '</label>').join('') + '</div>';
        }
        h += '</td>';
      }
      S.runden.forEach(r => {
        const n = (b && nf[r.id][b.id]) || new Array(N).fill(0);
        const m = (L.modus && L.modus[r.id]) || 'auto';
        const imBlock = block && bl.includes(r.id), nichtHier = bl && !bl.includes(r.id);
        h += '<td>';
        if (b) h += '<div class="nachfrage leise" title="Anzahl 1./2./3. … Wunsch">Wünsche <b style="color:var(--text)">' + n[0] + '</b>' + n.slice(1).map(x => ' / ' + x).join('') + '</div>';
        if (imBlock) h += '<div class="chip b" title="dieselbe Gruppe in ' + esc(bl.map(x => runde(x).name).join(', ')) + '">⛓ durchgehend (' + bl.length + ' ' + esc(B.runden) + ')</div>';
        else {
          h += '<select data-modus="' + L.id + '" data-runde="' + r.id + '"><option value="auto"' + (m === 'auto' ? ' selected' : '') + '>' + (nichtHier ? 'Automatisch (nur ' + esc(B.kopie) + ')' : 'Automatisch') + '</option><option value="frei"' + (m === 'frei' ? ' selected' : '') + '>' + txtFrei() + '</option><optgroup label="' + (LA() ? 'liest fest:' : 'fest:') + '">';
          S.buchReihe.forEach(id => { h += '<option value="' + esc(id) + '"' + (m === id ? ' selected' : '') + '>' + esc(buchKurz(id)) + '</option>'; });
          h += '</optgroup></select>';
        }
        h += '<div class="status">' + statusZelle(L, r.id) + '</div>' + ortRFeld(L, r) + '</td>';
      });
      h += '<td>' + (L.buch ? '' : '<button class="klein gefahr" data-act="leserWeg" data-id="' + L.id + '" title="' + esc(lk()) + ' entfernen">✕</button>') + '</td></tr>';
    });
    h += '</tbody></table></div><p><button type="button" data-act="angebotNeu">+ ' + esc(B.angebot) + ' von Hand anlegen</button> <button type="button" data-act="leserNeu">+ ' + (LA() ? 'weitere Lesekraft (ohne eigenes Buch)' : 'weitere ' + esc(B.leitung) + ' (ohne ' + ar('eigenes') + ' ' + esc(B.angebot) + ')') + '</button></p></div>';
    }

    // 4 Verteilen
    const grund = !hatDaten ? 'Zuerst in Schritt 1 die Wahlen der SuS laden.' : (!S.leser.some(L => L.buch) ? 'Es gibt noch keine ' + B.angebote + '.' : '');
    h += '<div class="kasten"><h2><span class="nr">4</span>Gruppen bilden</h2><div class="zeile"><button class="haupt" id="btnVerteilen" data-act="verteilen"' + (S.plan && !grund ? ' title="Nach Änderungen neu berechnen – mit derselben Losnummer"' : '') + (grund ? ' disabled title="' + esc(grund) + '"' : '') + '>' + (S.plan ? '↻ Gruppen aktualisieren' : '🎲 Gruppen bilden') + '</button>' + (S.plan && !grund ? ' <button type="button" data-act="wuerfeln" title="Neu auslosen: Wo mehrere gleich gut passen, entscheidet das Los neu. Regeln und Wünsche gelten weiter.">🎲 Neu bilden (neu auslosen)</button>' : '') + (grund ? '<span class="leerhinweis klein">' + esc(grund) + '</span>' : '') +
      '<span class="leise">Beachtet Höchst- und Mindestzahl, Zielgruppen, Vorgaben und 📌 feste Zuordnungen.' + (rg.keinDoppelt ? (LA() ? ' Kein Kind hört ein Buch zweimal.' : ' Niemand bekommt ' + ar('dasselbe') + ' ' + esc(B.angebot) + ' zweimal.') : '') + '</span></div>';
    if (S.plan) h += ergebnisHtml();
    h += '</div>';
    el.innerHTML = h;
    startEvents(el);
  }
  function statusZelle(L, r) {
    if (!S.plan || !S.plan.gruppen[r]) return '';
    const g = S.plan.gruppen[r][L.id];
    if (g) {
      const n = Object.values(S.plan.zuteilung[r]).filter(l => l === L.id).length;
      const kl = ueberVoll(L.id, n + 0) && n > capVon(L.id) + 1 ? 'r' : (ueberVoll(L.id, n) || n < Verteilung.mindestzahl(L, S.einst) ? 'y' : 'g');
      return (g.kopie ? '<span class="chip y" title="zusätzliche Gruppe">' + (g.block ? '⛓ ' : '') + esc(BG().kopie) + ': ' + esc(buchKurz(g.buch)) + '</span> ' : '') + '<span class="chip ' + kl + '">' + n + (unbegr(L.id) ? ' / ∞' : '') + ' SuS</span>';
    }
    const a = (S.plan.ausfall[r] || []).filter(x => x.leser === L.id).pop();
    if (a) return '<span class="chip r">fällt aus</span> <span class="leise">' + esc(grundTxt(a)) + '</span>';
    const bl = L.buch ? Verteilung.laeuftUeber(L, S.runden.map(x => x.id)) : null;
    if (bl && !bl.includes(r)) return '<span class="chip">' + txtFrei() + '</span> <span class="leise">(' + esc(BG().angebot) + ' hier nicht angeboten)</span>';
    return '<span class="chip">' + txtFrei() + '</span>';
  }
  const RANGFARBEN = { 1: '#2e7d4f', 2: '#8fb84a', 3: '#e0a73a', 0: '#8f74c2', '-1': '#d0554c', x: '#7a1f1a' };
  const rangFarbe = k => RANGFARBEN[k] || '#c9a66b';
  function ergebnisHtml() {
    const B = BG(), N = nW();
    let h = '<div class="ergebnis">';
    const reihe = []; for (let k = 1; k <= N; k++) reihe.push(String(k)); reihe.push('0', '-1', 'x');
    S.runden.forEach(r => {
      const z = S.plan.zuteilung[r.id] || {};
      const cnt = {}; reihe.forEach(k => { cnt[k] = 0; });
      S.schueler.forEach(s => { if (!(s.id in z)) return; const rg = rangVon(s, r.id); const k = rg === null ? 'x' : String(rg); cnt[k] = (cnt[k] || 0) + 1; });
      const ges = Object.values(cnt).reduce((a, b) => a + b, 0) || 1;
      h += '<div class="runde"><h3>' + esc(rundenLabel(r)) + '</h3><div class="balken">';
      reihe.forEach(k => { if (cnt[k]) h += '<span style="width:' + (100 * cnt[k] / ges) + '%;background:' + rangFarbe(k) + '" title="' + cnt[k] + '"></span>'; });
      h += '</div><div class="legende">';
      for (let k = 1; k <= N; k++) if (k <= 3 || cnt[k]) h += '<span>' + rangChip(k) + ' ' + wunschName(k) + ': <b>' + cnt[k] + '</b></span>';
      h += (cnt[0] ? '<span>' + rangChip(0) + ' ohne Wahl: <b>' + cnt[0] + '</b></span>' : '') + (cnt[-1] ? '<span>' + rangChip(-1) + ' Notlösung: <b>' + cnt[-1] + '</b></span>' : '') + (cnt.x ? '<span>' + rangChip(null) + ' ohne Platz: <b>' + cnt.x + '</b></span>' : '') + '</div>';
      h += '<div class="leise" style="font-size:13px;margin-top:6px">' + Object.keys(S.plan.gruppen[r.id]).length + ' Gruppen</div></div>';
    });
    h += '</div>';
    // Hinweise
    const li = [];
    S.runden.forEach(r => {
      const g = S.plan.gruppen[r.id];
      Object.keys(g).forEach(l => {
        if (!g[l].kopie) return;
        const br = blockRunden(r.id, l);
        if (br[0] !== r.id) return; // durchgehende Kopie nur einmal nennen
        const wann = br.length > 1 ? br.map(x => runde(x).name).join(', ') + ' (durchgehend)' : r.name;
        li.push(LA() ? '📖 <b>' + esc(leserName(leser(l))) + '</b> braucht für ' + esc(wann) + ' eine <b>Kopie</b> von „' + esc(buch(g[l].buch).titel) + '“.'
          : '➕ <b>' + esc(leserName(leser(l))) + '</b> übernimmt in ' + esc(wann) + ' eine <b>' + esc(B.kopie) + '</b> zu „' + esc(buch(g[l].buch).titel) + '“.');
      });
      (S.plan.ausfall[r.id] || []).forEach(a => { li.push('✖ ' + esc(r.name) + ': „' + esc(buch(a.buch).titel) + '“' + (a.kopie ? ' (' + esc(B.kopie) + ')' : '') + ' fällt aus – ' + esc(grundTxt(a)) + '.'); });
      const z = S.plan.zuteilung[r.id] || {};
      const not = S.schueler.filter(s => s.id in z && rangVon(s, r.id) === -1);
      if (not.length) li.push('⚠️ ' + esc(r.name) + ', kein Wunsch erfüllt: ' + not.map(s => esc(s.vorname + ' ' + s.nachname + ' (' + s.klasse + ')')).join(', '));
      { // Notplätze: Gruppen über ihren Plätzen (nur, wenn sonst jemand keinen Platz hätte)
        const voll = Object.keys(S.plan.gruppen[r.id] || {}).filter(l => Object.values(z).filter(x => x === l).length > capVon(l) && !unbegr(l));
        if (voll.length) li.push('➕ ' + esc(r.name) + ': Es fehlen Plätze, deshalb ' + (voll.length > 1 ? 'haben ' : 'hat ') + voll.map(l => '<b>' + esc(leserName(leser(l))) + '</b>').join(', ') + ' eine Person mehr als vorgesehen (Notplatz).'); }
      const op = ohnePlatz(r.id);
      if (op.length) li.push('<span style="color:var(--rot)">⛔ ' + esc(r.name) + ', ohne Platz: ' + op.map(s => esc(s.vorname + ' ' + s.nachname)).join(', ') + ' – Höchstzahl erhöhen, Zielgruppen prüfen oder weitere ' + esc(lk()) + ' eintragen.</span>');
    });
    (S.plan.hinweise || []).forEach(x => {
      if (x.art === 'fix') { const s = kind(x.sid); li.push('📌 ' + esc(s ? s.vorname + ' ' + s.nachname : x.sid) + ': feste Zuordnung zu „' + esc(buch(x.buch).titel) + '“ (' + esc((runde(x.runde) || {}).name || '') + ') nicht möglich – ' + (LA() ? 'das Buch' : ar('der') + ' ' + esc(B.angebot)) + ' findet dort nicht statt.'); }
    });
    if (S.runden.length > 1) {
      const pech = S.schueler.filter(s => S.runden.some(r => (s.wuensche[r.id] || []).length) && S.runden.every(r => { const rg = rangVon(s, r.id); return rg === undefined || rg !== 1; }));
      li.push('ℹ️ ' + pech.length + ' Kind(er) bekommen ' + (LA() ? 'in keiner Runde' : 'nie') + ' einen Erstwunsch' + (pech.length && pech.length <= 12 ? ': ' + pech.map(s => esc(s.vorname + ' ' + s.nachname)).join(', ') : '') + '.');
    }
    { // Freunde und Mischung (aus der aktuellen Einteilung, auch nach Verschieben von Hand)
      const k = Verteilung.kennzahlen({ runden: S.runden.map(x => x.id), schueler: S.schueler, einst: S.einst }, S.plan.zuteilung);
      if (k.mit) li.push('🤝 ' + k.mitZusammen + ' von ' + k.mit + ' Paaren „zusammen mit“ sind ' + (S.runden.length > 1 ? 'mindestens einmal ' : '') + 'in derselben Gruppe.' + (S.einst.freunde === 'aus' ? ' (Freunde werden zurzeit nicht beachtet.)' : ''));
      if (k.ohne) li.push('↔️ ' + (k.ohne - k.ohneZusammen) + ' von ' + k.ohne + ' Paaren „nicht zusammen mit“ sind getrennt.');
      const mi = S.einst.mischen || {};
      if (mi.art && mi.art !== 'aus' && k.mischung !== null) li.push('🔀 Mischung: Im Schnitt stellt ' + (mi.art === 'jahrgang' ? 'der größte Jahrgang' : 'die größte Klasse') + ' einer Gruppe ' + Math.round(100 * k.mischung) + ' % der Gruppe.');
    }
    if (li.length) h += '<ul class="hinweise">' + li.map(x => '<li>' + x + '</li>').join('') + '</ul>';
    h += '<p class="zeile" style="margin-top:12px"><button data-act="tab" data-tab="leser">→ Listen für ' + esc(B.leitungen) + '</button><button data-act="tab" data-tab="klassen">→ Aushang nach Klassen</button></p>';
    return h;
  }
  function startEvents(el) {
    const ab = $('#ablage', el), inp = $('#dateiCsv', el);
    if (ab) {
      ab.addEventListener('click', e => { if (e.target !== inp) inp.click(); });
      inp.addEventListener('change', () => { const f = Array.from(inp.files); inp.value = ''; dateienLaden(f); });
    }
    $$('[data-begriff]', el).forEach(i => i.addEventListener('change', () => {
      const k = i.dataset.begriff, v = i.value.trim();
      if (!v) { i.value = S.begriffe[k]; return; }
      S.begriffe[k] = v; vorlageMerken(); geaendert(false); alles();
    }));
    $$('[data-runde][data-feld]', el).forEach(i => i.addEventListener('change', () => { const R = runde(i.dataset.runde); R[i.dataset.feld] = i.value.trim(); if (i.dataset.feld === 'zeit') R.start = startAus(R.zeit, R.start); geaendert(false); alles(); }));
    $$('[data-weich]', el).forEach(i => i.addEventListener('change', () => {
      const k = i.dataset.weich;
      S.einst.mischen = S.einst.mischen || { art: 'aus', staerke: 'leicht' };
      if (k === 'mischArt') S.einst.mischen.art = i.value;
      else if (k === 'mischStaerke') S.einst.mischen.staerke = i.value;
      else S.einst.freunde = i.value;
      geaendert(true); alles();
    }));
    $$('[data-laeuft]', el).forEach(i => i.addEventListener('change', () => {
      const L = leser(i.dataset.laeuft);
      if (i.tagName === 'SELECT') {
        if (i.value === 'einzeln') delete L.laeuft;
        else if (i.value === 'alle') L.laeuft = 'alle';
        else L.laeuft = S.runden.map(r => r.id);
      } else {
        const rs = $$('[data-laeuft="' + L.id + '"][data-lr]', el).filter(c => c.checked).map(c => c.dataset.lr);
        L.laeuft = rs.length ? rs : 'alle';
      }
      geaendert(true); alles();
    }));
    $$('[data-regel]', el).forEach(i => i.addEventListener('change', () => {
      S.einst.regeln = Verteilung.regeln(S.einst); S.einst.regeln[i.dataset.regel] = i.checked; geaendert(true); alles();
    }));
    $$('[data-einst]', el).forEach(i => i.addEventListener('change', () => {
      const k = i.dataset.einst;
      if (k === 'alleRunden') {
        S.einst.alleRunden = i.checked;
        S.schueler.forEach(s => S.runden.forEach(r => { if (s.herkunft[r.id] === 'fehlt') s.teilnahme[r.id] = i.checked; }));
      } else if (k === 'punkte') {
        const p = i.value.split(/[,;\s]+/).filter(Boolean).map(x => parseFloat(x.replace(',', '.')));
        if (!p.length || p.some(x => !(x >= 0))) { toast('Bitte Zahlen durch Komma getrennt eingeben, z. B. 0, 1, 3.'); alles(); return; }
        S.einst.punkte = p;
        const vorher = S.einst.notloesung; punkteAnpassen();
        if (S.einst.notloesung !== vorher) toast('„Keiner erfüllt“ muss mehr Punkte haben als der letzte Wunsch – jetzt ' + S.einst.notloesung + '.');
      } else if (k === 'notloesung') {
        const v = parseFloat(i.value);
        if (!(v >= 0)) { i.value = S.einst.notloesung; return; }
        S.einst.notloesung = v;
        if (v <= S.einst.punkte[nW() - 1]) toast('Hinweis: „Keiner erfüllt“ hat nicht mehr Punkte als der letzte Wunsch.');
      } else {
        const v = parseInt(i.value, 10);
        if (!(v > 0)) { i.value = S.einst[k]; return; }
        S.einst[k] = v;
        if (S.einst.min > S.einst.max) S.einst.min = S.einst.max;
      }
      geaendert(true); alles();
    }));
    $$('[data-buchtitel]', el).forEach(i => i.addEventListener('change', () => { S.buecher[i.dataset.buchtitel].titel = i.value.trim() || S.buecher[i.dataset.buchtitel].titel; geaendert(false); alles(); }));
    $$('[data-leser]', el).forEach(i => i.addEventListener('change', () => {
      const L = leser(i.dataset.leser), f = i.dataset.feld;
      if (f === 'max') {
        const v = plaetzeAus(i.value);
        if (v) L.max = v; else delete L.max;
        geaendert(true); alles(); return;
      }
      if (f === 'min') {
        const v = parseInt(i.value, 10);
        if (v > 0) L[f] = v; else { delete L[f]; i.value = ''; }
        geaendert(true); renderBanner(); return;
      }
      L[f] = i.value.trim();
      if (f === 'ziel') { geaendert(true); renderBanner(); return; }
      geaendert(false); renderLeser(); renderKlassen();
    }));
    $$('[data-ortr]', el).forEach(i => i.addEventListener('change', () => {
      const L = leser(i.dataset.ortr), k = i.dataset.art, r = i.dataset.rr, v = i.value.trim();
      L[k] = L[k] || {};
      if (v) L[k][r] = v; else delete L[k][r];
      if (!Object.keys(L[k]).length) delete L[k];
      geaendert(false); renderLeser(); renderKlassen();
    }));
    const dl = $('#dateiLeser', el);
    if (dl) dl.addEventListener('change', () => { const f = dl.files[0]; dl.value = ''; if (f) leserDatei(f); });
    $$('[data-modus]', el).forEach(i => i.addEventListener('change', () => { const L = leser(i.dataset.modus); L.modus = L.modus || {}; L.modus[i.dataset.runde] = i.value; geaendert(true); renderBanner(); }));
  }

  /* ---------- 1 Rohdaten ---------- */
  const rohFilter = { text: '', klasse: '', herkunft: '' };
  function renderRoh() {
    const el = $('#tab-roh');
    if (!S.schueler.length) { el.innerHTML = '<div class="leer">Noch keine Daten – auf der Startseite in Schritt 1 die Wahldateien hineinziehen oder auswählen. Dann erscheinen hier alle SuS mit ihren Wünschen.</div>'; return; }
    const N = nW();
    let h = '<div class="filter"><h2 style="margin:0 12px 0 0">Rohdaten</h2><input type="text" id="rohSuche" placeholder="🔎 Name suchen" value="' + esc(rohFilter.text) + '">';
    h += '<select id="rohKlasse"><option value="">alle Klassen</option>' + klassen().map(k => '<option' + (k === rohFilter.klasse ? ' selected' : '') + '>' + esc(k) + '</option>').join('') + '</select>';
    h += '<select id="rohHerkunft"><option value="">alle</option>' + ['Wahl', 'Nachmeldung', 'ohne Wahl'].map(k => '<option' + (k === rohFilter.herkunft ? ' selected' : '') + '>' + k + '</option>').join('') + '</select>';
    h += '<span class="abstand"></span><button class="haupt" data-act="nachmeldung">+ Nachmeldung</button>';
    S.runden.forEach(r => { h += '<button data-act="csvRoh" data-runde="' + r.id + '" title="Wahldaten von ' + esc(r.name) + ' inkl. Nachmeldungen als CSV">⬇ CSV ' + esc(r.name) + '</button>'; });
    h += '</div>';
    const liste = S.schueler.filter(s => {
      if (rohFilter.klasse && s.klasse !== rohFilter.klasse) return false;
      if (rohFilter.text && !(s.vorname + ' ' + s.nachname).toLowerCase().includes(rohFilter.text.toLowerCase())) return false;
      if (rohFilter.herkunft) { const hs = Object.values(s.herkunft).map(x => x === 'fehlt' ? 'ohne Wahl' : x); if (!hs.includes(rohFilter.herkunft)) return false; }
      return true;
    }).sort((a, b) => de(a.klasse, b.klasse) || sortKinder(a, b));
    h += '<div class="kasten" style="padding:0;overflow:auto;max-height:calc(100vh - 190px)"><table class="roh"><thead><tr><th>Klasse</th><th>Nachname</th><th>Vorname</th>';
    S.runden.forEach(r => { h += '<th class="trenn">' + esc(r.name) + ': 1. Wunsch</th>'; for (let i = 2; i <= N; i++) h += '<th>' + i + '.</th>'; h += '<th></th>'; });
    h += '<th></th></tr></thead><tbody>';
    liste.forEach(s => {
      h += '<tr><td>' + esc(s.klasse) + '</td><td>' + esc(s.nachname) + '</td><td>' + esc(s.vorname) + '</td>';
      // zugeteilte Angebote (alle Runden – ein Wunsch zählt rundenübergreifend)
      const zbs = S.runden.map(r => { const zug = S.plan && S.plan.zuteilung[r.id] && S.plan.zuteilung[r.id][s.id]; return zug && S.plan.gruppen[r.id][zug] ? S.plan.gruppen[r.id][zug].buch : null; }).filter(Boolean);
      S.runden.forEach(r => {
        const w = s.wuensche[r.id] || [];
        for (let i = 0; i < N; i++) h += '<td class="w' + (i === 0 ? ' trenn' : '') + (w[i] && zbs.includes(w[i]) ? ' zu' : '') + '" title="' + esc(w[i] ? buchKurz(w[i]) : '') + '">' + (w[i] ? esc(buchKurz(w[i])) : (i === 0 ? '<span class="leise">–</span>' : '')) + '</td>';
        const hk = s.herkunft[r.id];
        let chip = '';
        if (s.teilnahme[r.id] === false) chip = '<span class="chip">nimmt nicht teil</span>';
        else if (hk === 'Nachmeldung') chip = '<span class="chip y">Nachmeldung</span>';
        else if (hk === 'ohne Wahl' || hk === 'fehlt') chip = '<span class="chip l">ohne Wahl</span>';
        const f = S.fix[r.id] && S.fix[r.id][s.id];
        if (f) chip += ' <span class="pin" title="' + esc(f.quelle + ': ' + buchKurz(f.buch)) + '">📌</span>';
        h += '<td>' + chip + '</td>';
      });
      h += '<td><button class="klein" data-act="bearbeiten" data-id="' + esc(s.id) + '">✎</button></td></tr>';
    });
    h += '</tbody></table></div><p class="leise">' + liste.length + ' von ' + S.schueler.length + ' SuS. Grün = zugeteilter Wunsch. Klick auf ✎ ändert Wünsche oder Teilnahme.</p>';
    el.innerHTML = h;
    const neu = () => { const p = $('#rohSuche').selectionStart; renderRoh(); const i = $('#rohSuche'); i.focus(); i.setSelectionRange(p, p); };
    $('#rohSuche').addEventListener('input', e => { rohFilter.text = e.target.value; neu(); });
    $('#rohKlasse').addEventListener('change', e => { rohFilter.klasse = e.target.value; renderRoh(); });
    $('#rohHerkunft').addEventListener('change', e => { rohFilter.herkunft = e.target.value; renderRoh(); });
  }

  function kindDialog(sid) {
    const s = sid ? kind(sid) : null, N = nW();
    const buchOpt = sel => '<option value="">–</option>' + S.buchReihe.map(id => '<option value="' + esc(id) + '"' + (id === sel ? ' selected' : '') + '>' + esc(buchKurz(id)) + '</option>').join('');
    let h = '<h3>' + (s ? 'Kind bearbeiten' : 'Nachmeldung eintragen') + '</h3><div class="formular">';
    h += '<label>Vorname<input type="text" name="vn" required value="' + esc(s ? s.vorname : '') + '"></label><label>Nachname<input type="text" name="nn" required value="' + esc(s ? s.nachname : '') + '"></label>';
    h += '<label>Klasse<input type="text" name="kl" list="klassenListe" required value="' + esc(s ? s.klasse : '') + '"><datalist id="klassenListe">' + klassen().map(k => '<option value="' + esc(k) + '">').join('') + '</datalist></label></div>';
    S.runden.forEach(r => {
      const w = s ? s.wuensche[r.id] || [] : [];
      h += '<h4 style="margin:14px 0 4px">' + esc(rundenLabel(r)) + ' <label style="font-weight:400;font-size:13px"><input type="checkbox" name="t_' + r.id + '"' + (!s || s.teilnahme[r.id] !== false ? ' checked' : '') + '> nimmt teil</label></h4><div class="formular" style="grid-template-columns:repeat(' + Math.min(N, 3) + ',1fr)">';
      for (let i = 0; i < N; i++) h += '<label>' + (i + 1) + '. Wunsch<select name="w_' + r.id + '_' + i + '">' + buchOpt(w[i]) + '</select></label>';
      h += '</div>';
    });
    // Freunde / Partner (gilt in beide Richtungen)
    const fr = { mit: [], ohne: [] };
    if (s) ['mit', 'ohne'].forEach(art => {
      fr[art] = (s[art] || []).filter(id => kind(id));
      S.schueler.forEach(x => { if (x !== s && (x[art] || []).includes(s.id) && !fr[art].includes(x.id)) fr[art].push(x.id); });
    });
    const kindTxt = x => x.nachname + ', ' + x.vorname + ' (' + x.klasse + ')';
    h += '<datalist id="kinderListe">' + S.schueler.filter(x => x !== s).slice().sort(sortKinder).map(x => '<option value="' + esc(kindTxt(x)) + '">').join('') + '</datalist>';
    h += '<h4 style="margin:14px 0 4px">Freunde / Partner <span class="leise" style="font-weight:400;font-size:13px">– optional, Stärke unter Einstellungen</span></h4><div class="formular freunde">' +
      '<div><b style="font-size:13px">zusammen mit</b><div class="fliste" data-fliste="mit"></div><input type="search" data-fsuche="mit" list="kinderListe" placeholder="🔎 Name suchen …"></div>' +
      '<div><b style="font-size:13px">nicht zusammen mit</b><div class="fliste" data-fliste="ohne"></div><input type="search" data-fsuche="ohne" list="kinderListe" placeholder="🔎 Name suchen …"></div></div>';
    h += '<p class="leise" style="font-size:13px">Ohne Wünsche wird das Kind in eine Gruppe mit freien Plätzen gesetzt.</p><div class="dlgknoepfe">';
    if (s) h += '<button type="button" class="gefahr" id="dlgLoeschen" style="margin-right:auto">Kind entfernen</button>';
    h += '<button value="abbruch" formnovalidate>Abbrechen</button><button class="haupt" value="ok">Speichern</button></div>';
    const d = $('#dlg'), f = $('#dlgInhalt');
    f.innerHTML = h; d.returnValue = '';
    function freundeZeigen() {
      ['mit', 'ohne'].forEach(art => {
        $('[data-fliste="' + art + '"]', f).innerHTML = fr[art].map(id => { const x = kind(id); return '<span class="chip ' + (art === 'mit' ? 'g' : 'r') + '">' + esc(x.vorname + ' ' + x.nachname + ' (' + x.klasse + ')') + ' <button type="button" class="fweg" data-fweg="' + art + '" data-id="' + esc(id) + '" title="entfernen">✕</button></span>'; }).join(' ') || '<span class="leise" style="font-size:13px">–</span>';
      });
      $$('[data-fweg]', f).forEach(b => { b.onclick = () => { fr[b.dataset.fweg] = fr[b.dataset.fweg].filter(x => x !== b.dataset.id); freundeZeigen(); }; });
    }
    $$('[data-fsuche]', f).forEach(i => {
      const nehmen = () => {
        const x = S.schueler.find(k => k !== s && kindTxt(k) === i.value);
        if (!x) return;
        const art = i.dataset.fsuche, anders = art === 'mit' ? 'ohne' : 'mit';
        if (!fr[art].includes(x.id)) fr[art].push(x.id);
        fr[anders] = fr[anders].filter(id => id !== x.id);
        i.value = ''; freundeZeigen();
      };
      i.addEventListener('input', nehmen);
      i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nehmen(); } });
    });
    freundeZeigen();
    d.showModal();
    if ($('#dlgLoeschen')) $('#dlgLoeschen').onclick = () => {
      if (!confirm(s.vorname + ' ' + s.nachname + ' wirklich entfernen?')) return;
      S.schueler = S.schueler.filter(x => x !== s);
      S.runden.forEach(r => { if (S.fix[r.id]) delete S.fix[r.id][s.id]; if (S.plan && S.plan.zuteilung[r.id]) delete S.plan.zuteilung[r.id][s.id]; });
      d.close(); geaendert(true); alles();
    };
    d.onclose = () => {
      if (d.returnValue !== 'ok') return;
      const fd = new FormData(f);
      const vn = norm(fd.get('vn')), nn = norm(fd.get('nn')), kl = norm(fd.get('kl')).replace(/\s+/g, '').toLowerCase();
      if (!vn || !nn || !kl) return;
      const ziel = s || { id: (vn + '|' + nn + '|' + kl).toLowerCase(), herkunft: {}, wuensche: {}, teilnahme: {} };
      if (!s && kind(ziel.id)) { alert('Dieses Kind gibt es schon – bitte über ✎ bearbeiten.'); return; }
      Object.assign(ziel, { vorname: vn, nachname: nn, klasse: kl });
      S.runden.forEach(r => {
        const w = Array.from({ length: N }, (_, i) => fd.get('w_' + r.id + '_' + i)).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);
        const vorher = JSON.stringify(ziel.wuensche[r.id] || []);
        ziel.wuensche[r.id] = w;
        ziel.teilnahme[r.id] = !!fd.get('t_' + r.id);
        if (!s) ziel.herkunft[r.id] = 'Nachmeldung';
        else if (vorher !== JSON.stringify(w) && ziel.herkunft[r.id] !== 'Nachmeldung') ziel.herkunft[r.id] = w.length ? 'Nachmeldung' : 'ohne Wahl';
      });
      if (!s) { ziel.app = true; S.schueler.push(ziel); } // in der App nachgemeldet: bleibt beim erneuten Einlesen erhalten
      ['mit', 'ohne'].forEach(art => { // beidseitig speichern: hier die Liste, bei den anderen den Rückverweis entfernen
        const vorher = JSON.stringify(ziel[art] || []);
        S.schueler.forEach(x => { if (x !== ziel && x[art] && x[art].includes(ziel.id) && !fr[art].includes(x.id)) x[art] = x[art].filter(id => id !== ziel.id); });
        if (fr[art].length) ziel[art] = fr[art].slice(); else delete ziel[art];
        if (vorher !== JSON.stringify(ziel[art] || []) && S.plan) S.veraltet = true;
      });
      if (!S.plan) { geaendert(true); alles(); toast(s ? 'Gespeichert.' : 'Nachmeldung eingetragen.'); return; }
      // Gruppen stehen schon: abgemeldete Runden austragen, offene Runden einsortieren – alle anderen bleiben, wo sie sind
      S.runden.forEach(r => {
        if (ziel.teilnahme[r.id] === false && S.plan.zuteilung[r.id]) {
          // fehlt das Kind in einer Runde eines durchgehenden Angebots, verlässt es den ganzen Block
          const l = S.plan.zuteilung[r.id][ziel.id];
          const rs = l ? blockRunden(r.id, l) : [r.id];
          rs.forEach(x => { delete S.plan.zuteilung[x][ziel.id]; if (S.fix[x]) delete S.fix[x][ziel.id]; });
        }
      });
      const neu = einsortieren(ziel);
      if (s) geaendert(true); else geaendert(false); // geänderte Wünsche: Hinweis auf Neu-Verteilen anbieten
      alles();
      if (neu) zeigeEinsortiert(ziel, neu);
      else toast('Gespeichert.');
    };
  }

  /* Ein Kind nachträglich in die bestehenden Gruppen setzen, ohne andere zu verschieben.
     Sucht über alle offenen Runden die Kombination mit den wenigsten Punkten (Regeln, Plätze und Zielgruppen beachten). */
  function einsortieren(s) {
    const offen = S.runden.filter(r => s.teilnahme[r.id] !== false && S.plan.zuteilung[r.id] && !(s.id in S.plan.zuteilung[r.id]));
    if (!offen.length) return null;
    const schon = {};
    S.runden.forEach(r => { const l = S.plan.zuteilung[r.id] && S.plan.zuteilung[r.id][s.id]; if (l && S.plan.gruppen[r.id][l]) schon[r.id] = S.plan.gruppen[r.id][l].buch; });
    const kost = (r, b) => {
      if (!b) return 30;
      return Verteilung.wunschPunkte(s, r, b, S.einst); // Wunsch zählt rundenübergreifend
    };
    const opts = offen.map(r => gruppenVon(r.id).filter(g => !g.block && g.kinder.length < capVon(g.L.id) && Verteilung.darf(S.leser, s, g.L.id, g.buch)).map(g => ({ r: r.id, lid: g.L.id, buch: g.buch, n: g.kinder.length }))
      .concat([{ r: r.id, lid: null, buch: null, n: 0 }]));
    let best = null, bw = Infinity;
    const keinDoppelt = regel('keinDoppelt');
    (function rek(i, wahl) {
      if (i === offen.length) {
        const buecher = Object.values(schon).concat(wahl.map(o => o.buch).filter(Boolean));
        if (keinDoppelt && new Set(buecher).size < buecher.length) return; // Angebot doppelt
        let c = 0;
        Object.keys(schon).forEach(r => { c += kost(r, schon[r]); });
        wahl.forEach(o => { c += kost(o.r, o.buch); });
        const w = c * c + wahl.reduce((a, o) => a + o.n * 0.01, 0) + Math.random() * 0.001;
        if (w < bw) { bw = w; best = wahl.slice(); }
        return;
      }
      opts[i].forEach(o => { wahl.push(o); rek(i + 1, wahl); wahl.pop(); });
    })(0, []);
    best.forEach(o => { S.plan.zuteilung[o.r][s.id] = o.lid; });
    speichern();
    return best;
  }
  function zeigeEinsortiert(s, wahl) {
    let h = '<h3>' + esc(s.vorname + ' ' + s.nachname) + ' (' + esc(s.klasse) + ') ist eingeteilt</h3><p class="leise" style="margin-top:0">Alle anderen Kinder bleiben, wo sie sind. Gedruckte Listen der betroffenen Gruppen bitte ergänzen.</p><table><tbody>';
    wahl.forEach(o => {
      const R = runde(o.r);
      if (!o.lid) { h += '<tr><td>' + esc(rundenLabel(R)) + '</td><td colspan="2" style="color:var(--rot)">kein freier (passender) Platz – Höchstzahl erhöhen oder von Hand zuteilen</td></tr>'; return; }
      const L = leser(o.lid);
      h += '<tr><td>' + esc(rundenLabel(R)) + '</td><td>' + rangChip(Verteilung.rang(s, o.r, o.buch)) + ' <b>' + esc(buch(o.buch).titel) + '</b></td><td class="leise">' + esc([ortIn(L, o.r) ? raumTxt(ortIn(L, o.r)) : '', L.name].filter(Boolean).join(' · ')) + '</td></tr>';
    });
    h += '</tbody></table><div class="dlgknoepfe"><button class="haupt" value="ok">OK</button></div>';
    $('#dlgInhalt').innerHTML = h; $('#dlg').onclose = null;
    setTimeout(() => $('#dlg').showModal(), 0);
  }
  function csvZelle(v) { v = String(v == null ? '' : v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function csvRoh(r) {
    const R = runde(r), N = nW();
    const wk = []; for (let k = 1; k <= N; k++) wk.push(wunschName(k));
    const z = [['Vorname', 'Nachname', 'Zusätzliche Informationen', 'Gruppe', ...wk, 'Vorgabe', 'Zugewiesen', 'Besitzer']];
    S.schueler.filter(s => s.teilnahme[r] !== false).sort((a, b) => de(a.klasse, b.klasse) || sortKinder(a, b)).forEach(s => {
      const w = s.wuensche[r] || [];
      const f = S.fix[r] && S.fix[r][s.id];
      const zl = S.plan && S.plan.zuteilung[r] && S.plan.zuteilung[r][s.id];
      const zb = zl && S.plan.gruppen[r][zl] ? S.plan.gruppen[r][zl].buch : '';
      const hk = s.herkunft[r];
      z.push([s.vorname, s.nachname, s.klasse, 'Klasse ' + s.klasse, ...wk.map((_, i) => w[i] ? buch(w[i]).roh || buchKurz(w[i]) : ''),
        f ? buch(f.buch).roh || buchKurz(f.buch) : '', zb ? buch(zb).roh || buchKurz(zb) : '', hk === 'Nachmeldung' ? 'Nachmeldung' : (hk === 'Wahl' ? '' : 'ohne Wahl')]);
    });
    const name = S.titel + ' - ' + R.name + ' ' + (R.zeit || '').replace(/:/g, '_').replace('–', '-') + '.csv';
    download(name, '\uFEFF' + z.map(x => x.map(csvZelle).join(';')).join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
  }

  /* ---------- Verschieben ---------- */
  function andereRunden(sid, r) { // [{R, buch}] der anderen Runden
    return S.runden.filter(x => x.id !== r).map(x => { const l = S.plan.zuteilung[x.id] && S.plan.zuteilung[x.id][sid]; return l && S.plan.gruppen[x.id][l] ? { R: x, buch: S.plan.gruppen[x.id][l].buch } : null; }).filter(Boolean);
  }
  function verschiebenDialog(sid, r) {
    const s = kind(sid); if (!s || !S.plan) return;
    const R = runde(r);
    const jetzt = S.plan.zuteilung[r] && S.plan.zuteilung[r][sid];
    const andere = regel('keinDoppelt') ? andereRunden(sid, r) : [];
    const f = S.fix[r] && S.fix[r][sid];
    let h = '<h3>' + esc(s.vorname + ' ' + s.nachname) + ' <span class="leise">(' + esc(s.klasse) + ')</span> – ' + esc(rundenLabel(R)) + '</h3>';
    const w = s.wuensche[r] || [];
    h += '<p class="leise" style="margin-top:0">Wünsche: ' + (w.length ? w.map((b, i) => (i + 1) + '. ' + esc(buch(b).titel)).join(' · ') : 'keine (ohne Wahl)') + '</p><div class="wahl">';
    gruppenVon(r).forEach(g => {
      const rg = Verteilung.rang(s, r, g.buch);
      const ausgenommen = blockRunden(r, g.L.id).concat(jetzt ? blockRunden(r, jetzt) : []);
      const dop = andere.find(a => a.buch === g.buch && !ausgenommen.includes(a.R.id));
      const sp = Verteilung.sperre(S.leser, s, g.L.id, g.buch);
      const grund = dop ? (LA() ? 'hört dieses Buch schon in einer anderen Runde' : 'schon in „' + dop.R.name + '“') : (sp ? 'nur für ' + sp : '');
      const n = g.kinder.length, cap = capVon(g.L.id);
      h += '<button type="button" data-ziel="' + g.L.id + '"' + (g.L.id === jetzt ? ' class="jetzt"' : '') + (grund ? ' disabled title="' + esc(grund) + '"' : '') + '>' + rangChip(rg) +
        '<span style="flex:1"><b>' + esc(buchKurz(g.buch)) + '</b>' + (g.kopie ? ' <span class="chip y">' + esc(BG().kopie) + '</span>' : '') + (g.block ? ' <span class="chip b" title="dieselbe Gruppe in allen diesen ' + esc(BG().runden) + '">⛓ ' + esc(blockRunden(r, g.L.id).map(x => runde(x).name).join(', ')) + '</span>' : '') + '<br><span class="leise" style="font-size:13px">' + esc(leserName(g.L)) + (ortIn(g.L, r) ? ' · ' + esc(raumTxt(ortIn(g.L, r))) : '') +
        (dop ? (LA() ? ' · schon in anderer Runde' : ' · schon in „' + esc(dop.R.name) + '“') : '') + (sp && !dop ? ' · nur für ' + esc(sp) : '') + '</span></span>' +
        '<span class="chip ' + (n >= cap && !unbegr(g.L.id) ? 'r' : 'g') + '">' + n + '/' + capTxt(g.L.id) + '</span></button>';
    });
    h += '</div><div class="dlgknoepfe">' + (f ? '<button type="button" id="dlgLoesen" style="margin-right:auto">📌 Festlegung lösen (' + esc(f.quelle) + ')</button>' : '') + '<button value="abbruch">Schließen</button></div>';
    h += '<p class="leise" style="font-size:13px;margin-bottom:0">Ihre Wahl wird mit 📌 festgehalten und bleibt auch beim Neu-Verteilen erhalten.</p>';
    const d = $('#dlg'), fm = $('#dlgInhalt');
    fm.innerHTML = h; d.onclose = null; d.showModal();
    $$('[data-ziel]', fm).forEach(b => b.addEventListener('click', () => { verschieben(sid, r, b.dataset.ziel); d.close(); }));
    if ($('#dlgLoesen')) $('#dlgLoesen').onclick = () => { delete S.fix[r][sid]; geaendert(false); d.close(); alles(); toast('Festlegung gelöst – wirkt beim nächsten Verteilen.'); };
  }
  function verschieben(sid, r, lid) {
    const g = S.plan.gruppen[r][lid]; if (!g) return;
    const s = kind(sid);
    const ziel = blockRunden(r, lid);                                  // durchgehend: alle Runden des Blocks
    const jetzt = S.plan.zuteilung[r][sid];
    const alt = jetzt ? blockRunden(r, jetzt) : [r];
    const dop = regel('keinDoppelt') && andereRunden(sid, r).find(a => a.buch === g.buch && !ziel.includes(a.R.id) && !alt.includes(a.R.id));
    if (dop) { toast(s.vorname + (LA() ? ' hört „' + buch(g.buch).titel + '“ schon in einer anderen Runde.' : ' ist schon in „' + dop.R.name + '“ bei „' + buch(g.buch).titel + '“.')); return; }
    const sp = Verteilung.sperre(S.leser, s, lid, g.buch);
    if (sp) { toast('„' + buch(g.buch).titel + '“ ist nur für ' + sp + ' – ' + s.vorname + ' ist in Klasse ' + s.klasse + '.'); return; }
    const fehlt = ziel.filter(x => s.teilnahme[x] === false);
    if (fehlt.length) { toast(s.vorname + ' nimmt an ' + fehlt.map(x => runde(x).name).join(', ') + ' nicht teil – „' + buch(g.buch).titel + '“ läuft aber durchgehend.'); return; }
    S.fix = S.fix || {};
    // alten Block verlassen: in den übrigen Runden neu einsortieren (andere Kinder bleiben, wo sie sind)
    const frei = new Set(alt.filter(x => !ziel.includes(x)));
    ziel.forEach(x => { const l = S.plan.zuteilung[x] && S.plan.zuteilung[x][sid]; if (l) blockRunden(x, l).forEach(y => { if (!ziel.includes(y)) frei.add(y); }); });
    frei.forEach(x => { delete S.plan.zuteilung[x][sid]; if (S.fix[x]) delete S.fix[x][sid]; });
    ziel.forEach(x => {
      S.plan.zuteilung[x][sid] = lid;
      S.fix[x] = S.fix[x] || {};
      S.fix[x][sid] = { buch: g.buch, leser: lid, quelle: 'manuell' };
    });
    if (frei.size) einsortieren(s);
    const n = Object.values(S.plan.zuteilung[r]).filter(l => l === lid).length;
    geaendert(false); alles();
    toast(s.vorname + ' → ' + buch(g.buch).titel + (ziel.length > 1 ? ' (durchgehend: ' + ziel.map(x => runde(x).name).join(', ') + ')' : '') + (ueberVoll(lid, n) ? ' (Gruppe hat jetzt ' + n + ' – über der Höchstzahl)' : ''));
  }

  /* ---------- 2 Nach Leitungen ---------- */
  function keinPlan() { return '<div class="leer">Noch keine Gruppen gebildet.<br><br><button class="haupt" data-act="tab" data-tab="start">Zur Startseite → „Gruppen bilden“</button></div>'; }
  function kindLi(s, r) {
    const f = S.fix[r] && S.fix[r][s.id];
    return '<li><span class="kind" draggable="true" data-kind="' + esc(s.id) + '" data-r="' + r + '">' + esc(s.nachname + ', ' + s.vorname) + ' <span class="kl">' + esc(s.klasse) + '</span> ' + rangChip(rangVon(s, r)) + (f ? ' <span class="pin" title="' + esc(f.quelle) + '">📌</span>' : '') + '</span></li>';
  }
  function renderLeser() {
    const el = $('#tab-leser');
    if (!S.plan) { el.innerHTML = keinPlan(); return; }
    const B = BG();
    let h = '<div class="filter"><h2 style="margin:0 12px 0 0">Nach ' + esc(B.leitungenDat) + '</h2><span class="leise">Kinder per Maus in eine andere Gruppe ziehen oder anklicken.</span><span class="abstand"></span>' +
      '<button data-act="druckUebersicht">🖨 Raumübersicht</button><button class="haupt" data-act="druckLeser">🖨 Listen für ' + esc(B.leitungen) + '</button></div>';
    h += '<div class="karten">';
    S.leser.forEach(L => {
      const aktiv = S.runden.some(r => S.plan.gruppen[r.id] && S.plan.gruppen[r.id][L.id]);
      const extra = [L.max ? (L.max === 'unbegrenzt' ? 'Plätze unbegrenzt' : L.max + ' Plätze') : '', L.ziel ? 'für ' + L.ziel : '', L.hinweis || ''].filter(Boolean).join(', ');
      h += '<div class="karte"' + (aktiv ? '' : ' style="opacity:.6"') + '><header><div class="wer">' + esc(leserName(L)) + '</div><div class="leise" style="font-size:13px">' + (L.raum ? esc(raumTxt(L.raum)) : (LA() ? 'Raum noch offen' : 'Raum / Ort noch offen')) +
        (L.buch ? (LA() ? ' · eigenes Buch: ' : ' · ' + esc(B.angebot) + ': ') + esc(buch(L.buch).titel) : '') + (extra ? ' · ' + esc(extra) : '') + '</div></header>';
      S.runden.forEach(r => {
        const g = S.plan.gruppen[r.id] && S.plan.gruppen[r.id][L.id];
        if (!g) { h += '<div class="rundeblock frei"><b>' + esc(rundenLabel(r)) + '</b>: ' + txtFrei() + '</div>'; return; }
        const kinder = gruppenVon(r.id).find(x => x.L.id === L.id).kinder;
        const kl = ueberVoll(L.id, kinder.length) ? 'r' : 'g';
        h += '<div class="rundeblock" data-drop="' + L.id + '" data-r="' + r.id + '"><div class="kopfzeile"><span><span class="leise">' + esc(rundenLabel(r)) + '</span><br><span class="buchname">' + esc(buch(g.buch).titel) + '</span>' + (g.kopie ? ' <span class="chip y">' + esc(B.kopie) + '</span>' : '') + (ortAnders(L, r.id) ? '<br><span class="ortr">📍 ' + esc(ortZeile(L, r.id)) + '</span>' : '') + '</span><span class="chip ' + kl + '">' + kinder.length + '</span></div>';
        h += '<ol class="hoerer">' + kinder.map(s => kindLi(s, r.id)).join('') + '</ol></div>';
      });
      h += '</div>';
    });
    S.runden.forEach(r => {
      const op = ohnePlatz(r.id);
      if (op.length) h += '<div class="karte" style="border-color:var(--rot)"><header><div class="wer" style="color:var(--rot)">Ohne Platz – ' + esc(rundenLabel(r)) + '</div></header><div class="rundeblock"><ol class="hoerer">' + op.map(s => kindLi(s, r.id)).join('') + '</ol></div></div>';
    });
    h += '</div>';
    el.innerHTML = h;
    kindEvents(el);
    $$('[data-drop]', el).forEach(z => {
      z.addEventListener('dragover', e => { if (ziehen && ziehen.r === z.dataset.r) { e.preventDefault(); z.classList.add('ueber'); } });
      z.addEventListener('dragleave', () => z.classList.remove('ueber'));
      z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('ueber'); if (ziehen && ziehen.r === z.dataset.r) verschieben(ziehen.sid, ziehen.r, z.dataset.drop); ziehen = null; });
    });
  }
  let ziehen = null;
  function kindEvents(el) {
    $$('.kind', el).forEach(k => {
      k.addEventListener('click', () => verschiebenDialog(k.dataset.kind, k.dataset.r));
      k.addEventListener('dragstart', e => { ziehen = { sid: k.dataset.kind, r: k.dataset.r }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k.dataset.kind); });
      k.addEventListener('dragend', () => { ziehen = null; });
    });
  }

  /* ---------- 3 Nach Klassen ---------- */
  let klasseFilter = '';
  function zelleInfo(s, r) {
    const l = S.plan.zuteilung[r] && S.plan.zuteilung[r][s.id];
    if (!(S.plan.zuteilung[r] && s.id in S.plan.zuteilung[r])) return null;
    if (!l) return { titel: 'noch kein Platz', raum: '', wer: '' };
    const L = leser(l), g = S.plan.gruppen[r][l];
    return { titel: buch(g.buch).titel, raum: ortIn(L, r) ? raumTxt(ortIn(L, r)) : '', wer: L.name || '', hinweis: hwIn(L, r) };
  }
  function renderKlassen() {
    const el = $('#tab-klassen');
    if (!S.plan) { el.innerHTML = keinPlan(); return; }
    let h = '<div class="filter"><h2 style="margin:0 12px 0 0">Nach Klassen</h2><select id="klFilter"><option value="">alle Klassen</option>' + klassen().map(k => '<option' + (k === klasseFilter ? ' selected' : '') + '>' + esc(k) + '</option>').join('') + '</select>' +
      '<span class="leise">Klick auf ' + (LA() ? 'ein Buch' : ar('einen') + ' ' + esc(BG().angebot)) + ': Kind umsetzen.</span><span class="abstand"></span><button data-act="csvZuteilung">⬇ Als CSV (Excel)</button><button class="haupt" data-act="druckKlassen">🖨 Aushang drucken</button></div>';
    klassen().filter(k => !klasseFilter || k === klasseFilter).forEach(k => {
      const kinder = S.schueler.filter(s => s.klasse === k).sort(sortKinder);
      h += '<div class="klasse"><h3>Klasse ' + esc(k) + ' <span class="leise">(' + kinder.length + ')</span></h3><table><thead><tr><th>Name</th><th>Vorname</th>';
      S.runden.forEach(r => { h += '<th>' + esc(rundenLabel(r)) + '</th>'; });
      h += '</tr></thead><tbody>';
      kinder.forEach(s => {
        h += '<tr><td>' + esc(s.nachname) + '</td><td>' + esc(s.vorname) + '</td>';
        S.runden.forEach(r => {
          const z = zelleInfo(s, r.id);
          if (!z) { h += '<td class="zelle leise">nimmt nicht teil</td>'; return; }
          const f = S.fix[r.id] && S.fix[r.id][s.id];
          h += '<td class="zelle"><span class="kind" data-kind="' + esc(s.id) + '" data-r="' + r.id + '">' + rangChip(rangVon(s, r.id)) + ' <b>' + esc(z.titel) + '</b>' + (f ? ' <span class="pin">📌</span>' : '') + '<br><span class="raum">' + esc([z.raum, z.wer].filter(Boolean).join(' · ')) + '</span></span></td>';
        });
        h += '</tr>';
      });
      h += '</tbody></table></div>';
    });
    el.innerHTML = h;
    $('#klFilter').addEventListener('change', e => { klasseFilter = e.target.value; renderKlassen(); });
    $$('.kind', el).forEach(k => k.addEventListener('click', () => verschiebenDialog(k.dataset.kind, k.dataset.r)));
  }
  function csvZuteilung() {
    const B = BG();
    const kopf = ['Klasse', 'Nachname', 'Vorname'];
    S.runden.forEach(r => { kopf.push(r.name + ' ' + B.angebot, r.name + ' ' + (LA() ? 'Raum' : 'Raum/Ort'), r.name + ' ' + B.leitung, r.name + ' Wunsch'); });
    const z = [kopf];
    S.schueler.slice().sort((a, b) => de(a.klasse, b.klasse) || sortKinder(a, b)).forEach(s => {
      const row = [s.klasse, s.nachname, s.vorname];
      S.runden.forEach(r => {
        const info = zelleInfo(s, r.id); const rg = rangVon(s, r.id);
        row.push(info ? info.titel : 'nimmt nicht teil', info ? info.raum.replace(/^Raum /, '') : '', info ? info.wer : '', rg > 0 ? rg + '.' : rg === 0 ? 'ohne Wahl' : rg === -1 ? 'keiner' : '');
      });
      z.push(row);
    });
    download(S.titel + ' - Zuteilung.csv', '\uFEFF' + z.map(x => x.map(csvZelle).join(';')).join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
  }

  /* ---------- Drucken ---------- */
  function drucken(html) { $('#druck').innerHTML = html; setTimeout(() => window.print(), 50); }
  function druckLeser() {
    let h = '';
    S.leser.forEach(L => {
      const rs = S.runden.filter(r => S.plan.gruppen[r.id] && S.plan.gruppen[r.id][L.id]);
      if (!rs.length) return;
      h += '<div class="seite"><h1>' + esc(leserName(L)) + '</h1><div class="unter">' + esc(S.titel) + (L.raum ? ' · ' + (LA() || raumCode(L.raum) ? '' : 'Ort: ') + esc(raumTxt(L.raum)) : '') + '</div>' +
        (L.hinweis ? '<div class="unter"><b>Hinweis:</b> ' + esc(L.hinweis) + '</div>' : '');
      rs.forEach(r => {
        const g = gruppenVon(r.id).find(x => x.L.id === L.id);
        h += '<h2>' + esc(rundenLabel(r)) + ' – „' + esc(buch(g.buch).titel) + '“ (' + g.kinder.length + (LA() ? ' Kinder' : ' SuS') + ')</h2>' +
          (ortAnders(L, r.id) ? '<div class="unter"><b>' + (LA() ? 'Raum' : 'Ort') + ' (nur ' + esc(r.name) + '):</b> ' + esc(ortZeile(L, r.id)) + '</div>' : '') + '<table><thead><tr><th style="width:9mm">Nr</th><th>Nachname</th><th>Vorname</th><th style="width:20mm">Klasse</th><th class="box">da</th></tr></thead><tbody>';
        g.kinder.forEach((s, i) => { h += '<tr><td>' + (i + 1) + '</td><td>' + esc(s.nachname) + '</td><td>' + esc(s.vorname) + '</td><td>' + esc(s.klasse) + '</td><td class="box">☐</td></tr>'; });
        for (let i = 0; i < 2; i++) h += '<tr><td>&nbsp;</td><td></td><td></td><td></td><td class="box">☐</td></tr>';
        h += '</tbody></table>';
      });
      h += '</div>';
    });
    drucken(h);
  }
  function druckUebersicht() {
    const B = BG();
    let h = '<div class="seite aushang"><h1>' + esc(S.titel) + '</h1><div class="unter">' + (LA() ? 'Wer liest wo?' : 'Welche Gruppe ist wo?') + '</div>';
    S.runden.forEach(r => {
      h += '<h2>' + esc(rundenLabel(r)) + '</h2><table><thead><tr><th>' + esc(B.angebot) + '</th><th>' + esc(B.leitung) + '</th><th>' + raumKopf() + '</th><th style="width:22mm">' + (LA() ? 'Kinder' : 'SuS') + '</th></tr></thead><tbody>';
      gruppenVon(r.id).sort((a, b) => de(ortIn(a.L, r.id) || 'zzz', ortIn(b.L, r.id) || 'zzz')).forEach(g => { const hw = LA() ? '' : hwIn(g.L, r.id); h += '<tr><td>' + esc(buch(g.buch).titel) + (hw ? '<br><span class="klein">' + esc(hw) + '</span>' : '') + '</td><td>' + esc(leserName(g.L)) + '</td><td>' + esc(ortIn(g.L, r.id)) + '</td><td>' + g.kinder.length + '</td></tr>'; });
      h += '</tbody></table>';
    });
    drucken(h + '</div>');
  }
  function druckKlassen() {
    let h = '';
    const frage = LA() ? 'Wer hört welches Buch?' : 'Wer ist in ' + ar('welchem') + ' ' + BG().angebot + '?';
    klassen().filter(k => !klasseFilter || k === klasseFilter).forEach(k => {
      const kinder = S.schueler.filter(s => s.klasse === k).sort(sortKinder);
      h += '<div class="seite aushang"><h1>Klasse ' + esc(k) + '</h1><div class="unter">' + esc(S.titel) + ' – ' + esc(frage) + '</div><table><thead><tr><th>Name</th>';
      S.runden.forEach(r => { h += '<th>' + esc(rundenLabel(r)) + '</th>'; });
      h += '</tr></thead><tbody>';
      kinder.forEach(s => {
        h += '<tr><td><b>' + esc(s.nachname) + '</b>, ' + esc(s.vorname) + '</td>';
        S.runden.forEach(r => { const z = zelleInfo(s, r.id); h += '<td>' + (z ? '<b>' + esc(z.titel) + '</b><br><span class="klein">' + esc([z.raum, z.wer, z.hinweis].filter(Boolean).join(' · ')) + '</span>' : '–') + '</td>'; });
        h += '</tr>';
      });
      h += '</tbody></table></div>';
    });
    drucken(h);
  }

  /* ================= Aktionen ================= */
  function vorlageWaehlen(k) {
    if (!VORLAGEN[k] || k === S.vorlage) return;
    const alterTitel = S.begriffe.titel;
    const vorher = S.begriffe;
    S.vorlage = k;
    S.begriffe = k === 'eigene' ? Object.assign({}, vorher, { titel: VORLAGEN.eigene.titel }) : Object.assign({}, VORLAGEN[k]);
    if (S.titel === alterTitel) S.titel = S.begriffe.titel;
    else if (S.titel.startsWith(alterTitel + ' ')) S.titel = S.begriffe.titel + S.titel.slice(alterTitel.length);
    vorlageMerken(); geaendert(false); alles();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'verteilen') verteilen();
    else if (a === 'ortR') { ortOffen.add(b.dataset.id + '|' + b.dataset.r); renderStart(); const i = $('[data-ortr="' + b.dataset.id + '"][data-rr="' + b.dataset.r + '"]'); if (i) i.focus(); }
    else if (a === 'wuerfeln') { S.einst.seed = neuerWurf(); verteilen(); }
    else if (a === 'vorlage') vorlageWaehlen(b.dataset.vorlage);
    else if (a === 'begriffeZeigen') { e.preventDefault(); begriffeOffen = !begriffeOffen; renderStart(); }
    else if (a === 'unbegrenzt') { const L = leser(b.dataset.id); if (L.max === 'unbegrenzt') delete L.max; else L.max = 'unbegrenzt'; geaendert(true); alles(); }
    else if (a === 'tab') zeigeTab(b.dataset.tab);
    else if (a === 'zuPlaetzen') { const k = $('#schritt3'); if (k) { k.scrollIntoView({ behavior: 'smooth', block: 'start' }); const i = k.querySelector('[data-feld="max"]'); if (i) setTimeout(() => i.focus(), 400); } }
    else if (a === 'angebotNeu') {
      const t = (prompt('Neu anlegen – Name (' + BG().angebot + '):') || '').trim();
      if (!t) return;
      const b = buchAus(t);
      if (S.buecher[b.id]) { toast('„' + t + '“ gibt es schon.'); return; }
      S.buecher[b.id] = Object.assign(b, { ausListe: true }); S.buchReihe.push(b.id);
      S.leser.push({ id: 'L' + b.id, name: '', raum: '', buch: b.id, modus: {} });
      geaendert(true); alles(); const k = $('#schritt3'); if (k) k.scrollIntoView({ block: 'start' });
    }
    else if (a === 'leserNeu') { S.leser.push({ id: 'X' + Date.now().toString(36), name: '', raum: '', buch: null, modus: {} }); geaendert(true); alles(); }
    else if (a === 'leserWeg') { S.leser = S.leser.filter(L => L.id !== b.dataset.id); geaendert(true); alles(); }
    else if (a === 'nachmeldung') kindDialog(null);
    else if (a === 'bearbeiten') kindDialog(b.dataset.id);
    else if (a === 'csvRoh') csvRoh(b.dataset.runde);
    else if (a === 'csvZuteilung') csvZuteilung();
    else if (a === 'druckLeser') druckLeser();
    else if (a === 'druckUebersicht') druckUebersicht();
    else if (a === 'druckKlassen') druckKlassen();
    else if (a === 'fortsetzen') { const d = letztesProjekt(); if (d) { S = ergaenzen(d); vorlageMerken(); alles(); toast('Projekt „' + S.titel + '“ fortgesetzt.'); } }
    else if (a === 'verwerfen') { if (confirm('Das zuletzt bearbeitete Projekt aus dem Browser löschen?')) { localStorage.removeItem(SPEICHER); alles(); } }
    else if (a === 'leserLaden') $('#dateiLeser').click();
    else if (a === 'leserCsv') leserCsv();
    else if (a === 'allesLoeschen') {
      if (!confirm('Alle Daten ' + (LA() ? 'dieses Leseabends' : 'dieser Wahl') + ' löschen (Wahlen, ' + BG().leitungen + ', Zuteilung)?\nTipp: Vorher „Projekt sichern“, falls Sie es noch brauchen.')) return;
      S = leeresProjekt({ vorlage: S.vorlage, begriffe: S.begriffe }); localStorage.removeItem(SPEICHER); alles(); zeigeTab('start');
    }
  });
  $('#titel').addEventListener('change', e => { S.titel = e.target.value.trim() || BG().titel; geaendert(false); alles(); });
  $('#btnSpeichern').addEventListener('click', () => {
    if (!S.schueler.length) { toast('Noch nichts zu sichern.'); return; }
    download(S.titel + '.json', JSON.stringify(S, null, 1), 'application/json');
  });
  $('#btnOeffnen').addEventListener('click', () => $('#dateiProjekt').click());
  $('#dateiProjekt').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || !Array.isArray(d.schueler) || !Array.isArray(d.runden)) throw new Error('kein Projekt');
      S = ergaenzen(d); vorlageMerken(); speichern(); alles(); toast('Projekt geöffnet.');
    } catch (err) { alert('Diese Datei ist kein Wahlplaner-Projekt.'); }
  });

  // Dateien überall auf der Startseite ablegen (Wahlen und Listen der Leitungen)
  (function () {
    const tab = $('#tab-start');
    let tiefe = 0;
    const istDatei = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    const an = x => { tab.classList.toggle('ziehen', x); const ab = $('#ablage'); if (ab) ab.classList.toggle('ueber', x); };
    tab.addEventListener('dragenter', e => { if (!istDatei(e)) return; tiefe++; an(true); });
    tab.addEventListener('dragover', e => { if (istDatei(e)) e.preventDefault(); });
    tab.addEventListener('dragleave', e => { if (!istDatei(e)) return; tiefe = Math.max(0, tiefe - 1); if (!tiefe) an(false); });
    tab.addEventListener('drop', e => { if (!istDatei(e)) return; e.preventDefault(); tiefe = 0; an(false); dateienLaden(e.dataTransfer.files); });
  })();
  alles();
  const start = location.hash.replace('#', '');
  if (['start', 'roh', 'leser', 'klassen'].includes(start)) zeigeTab(start);
})();
