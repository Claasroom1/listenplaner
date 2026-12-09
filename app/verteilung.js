/* Wahlplaner – Verteilung der SuS auf Gruppen (Leseabend, Projekttage, WPK …).
   Neutral: enthält keine Daten, arbeitet nur mit dem, was übergeben wird.
   Intern heißen Angebote "buch" und Leitungen "leser" (Herkunft: Leseabend).

   Regeln (hart):  höchstens "max" SuS je Gruppe (je Angebot änderbar) · Zielgruppe (Jahrgänge/Klassen)
                   · auf Wunsch: kein Angebot zweimal über die Runden · Vorgaben/feste Zuordnungen bleiben.
   Ziel (weich):   möglichst wenige Punkte. Punkte je Wunschrang (Standard 0, 1, 3, 6 …),
                   kein Wunsch erfüllt ("Notlösung") 10. Punkte eines Kindes über alle
                   Runden werden quadriert → wer in Runde I Pech hatte, wird in Runde II bevorzugt.
   Gleichstand:    entscheidet der Würfel (Zufallszahl "seed", reproduzierbar).
   Mindestgröße:   (Schalter) Gruppen unter "min" fallen aus; (Schalter) freie Leitungen bekommen
                   eine Kopie/Parallelgruppe des am stärksten überbuchten Angebots.                */
(function (global) {
  'use strict';

  function zufall(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mischen(arr, rnd) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }

  const OHNE_PLATZ_MIN = 30;      // Punkte je Runde, wenn ein Kind keinen Platz bekommt
  const AUSGLEICH = 0.01;     // leichter Anreiz zu gleich großen Gruppen (nur Gleichstand-Entscheider)
  const UEBER_MIN = 500;          // Notplatz über den Plätzen: teurer als jeder Wunschgewinn, billiger als „ohne Platz“

  /* ---------- Regeln, Plätze, Zielgruppen ---------- */
  function regeln(einst) { return Object.assign({ keinDoppelt: true, kopien: true, aufloesen: true, notplatz: true }, (einst && einst.regeln) || {}); }
  // Plätze je Gruppe: eigene Zahl beim Angebot, sonst Einstellung; 'unbegrenzt' = so viele, wie teilnehmen (n)
  const unbegrenzt = L => !!L && L.max === 'unbegrenzt';
  function kapazitaet(L, einst, n) { if (unbegrenzt(L)) return Math.max(1, n || 9999); const v = L ? parseInt(L.max, 10) : NaN; return v > 0 ? v : einst.max; }
  function mindestzahl(L, einst) { const v = L ? parseInt(L.min, 10) : NaN; return v > 0 ? v : einst.min; }
  // Zielgruppe: "5, 6" = Jahrgänge · "7a, 7b" = Klassen · "5-7" = Jahrgänge 5 bis 7 · leer = alle
  function zielTeile(t) {
    return String(t || '').toLowerCase().replace(/[–—]/g, '-').split(/[,;\/+&]+|\s+und\s+/)
      .map(x => x.replace(/^\s*(jahrgang|jahrgänge|jg\.?|klassen?|kl\.?)\s*/, '').replace(/\s+/g, '')).filter(Boolean);
  }
  function zielPasst(t, klasse) {
    const teile = zielTeile(t);
    if (!teile.length) return true;
    const k = String(klasse || '').toLowerCase().replace(/\s+/g, '');
    const jg = parseInt(k, 10);
    return teile.some(x => {
      const m = x.match(/^(\d{1,2})-(\d{1,2})$/);
      if (m) return jg >= +m[1] && jg <= +m[2];
      if (/^\d{1,2}$/.test(x)) return jg === +x;
      return x === k;
    });
  }
  function zielVonBuch(leser, b) { const L = leser.find(x => x.buch === b); return L ? (L.ziel || '') : ''; }
  // Darf Kind s in die Gruppe von Leitung lid mit Angebot b? Liefert '' (ja) oder die verletzte Zielgruppe.
  function sperre(leser, s, lid, b) {
    const z1 = zielVonBuch(leser, b);
    if (!zielPasst(z1, s.klasse)) return z1;
    const L = leser.find(x => x.id === lid);
    if (L && L.buch !== b && L.ziel && !zielPasst(L.ziel, s.klasse)) return L.ziel;
    return '';
  }
  function darf(leser, s, lid, b) { return !sperre(leser, s, lid, b); }

  /* ---------- Teil 1: SuS auf feste Gruppen verteilen ---------- */
  /* Weiche Zusatzziele (nur, wenn eingeschaltet):
     · Mischen nach Klassen/Jahrgängen: je Gruppe Σ (Anzahl je Klasse)² · wMix.
       wMix = f / (4·Plätze_max + 2) mit f = 0,25 (leicht) bzw. 0,9 (stark). Ein einzelnes Kind ändert
       diesen Wert beim Wechsel um höchstens wMix·(4·Plätze_max) < f < 1 – also weniger als ein Wunschrang
       (kleinster Punkteschritt 0 → 1). Ein Wunsch geht damit bei Einzelwechseln immer vor.
       Zusätzlich zweistufig: Phase 1 verteilt nur nach Wünschen (= Ergebnis wie ohne diese Ziele),
       Phase 2 verbessert Freunde/Mischen, darf die Wunsch-Punkte aus Phase 1 aber nicht überschreiten
       (Ausnahme „Freunde stark“: dort darf für ein Freundespaar auch ein Wunsch weichen).
     · Freunde: je Runde, in der ein Paar in derselben Gruppe ist, −wF („zusammen“) bzw. +wF („nicht zusammen“);
       wF = 0,4 (leicht, schwächer als ein Wunschrang) bzw. 6·(Runden−1)+2 (stark, kann einen Wunschrang aufwiegen).
     Blöcke (Angebot über mehrere Runden): ein Kind ist in allen Runden des Blocks in derselben Gruppe. */
  function zuteilen(P, G, rnd) {
    const R = P.runden, nR = R.length;
    const S = P.schueler;
    const rg = regeln(P.einst);
    const LM = {}; P.leser.forEach(L => { LM[L.id] = L; });
    // Notplatz-Zuschlag wächst mit der Zahl der Runden: Ein Notplatz darf nie nur einen besseren Wunsch bringen
    // (größter Wunschgewinn eines Kindes ≤ pmax²·(2·Runden−1)), „ohne Platz“ bleibt immer schlechter als ein Notplatz.
    const pmax = Math.max(P.einst.notloesung, ...P.einst.punkte);
    const UEBER = Math.max(UEBER_MIN, pmax * pmax * (2 * nR - 1) + 1);
    const OHNE_PLATZ = Math.max(OHNE_PLATZ_MIN, Math.ceil(Math.sqrt(pmax * pmax + UEBER)) + 1);

    // Gruppen je Runde als Arrays
    const grp = R.map(r => Object.keys(G[r]).map(lid => ({ lid, buch: G[r][lid].buch, mit: [], cap: kapazitaet(LM[lid], P.einst, S.length), unb: unbegrenzt(LM[lid]), block: !!G[r][lid].block })));
    const teil = R.map(r => S.map(s => s.teilnahme[r] !== false));
    // Blöcke: verbundene Gruppen (gleiche Leitung) in allen Runden des Blocks
    const blockAktiv = grp.some(gs => gs.some(g => g.block));
    const link = grp.map((gs, ri) => gs.map(g => g.block ? R.map((_, rk) => grp[rk].findIndex(x => x.block && x.lid === g.lid)) : null));
    const ok = grp.map((gs, ri) => gs.map((g, gi) => S.map((s, si) => darf(P.leser, s, g.lid, g.buch) &&
      (!g.block || link[ri][gi].every((x, rk) => x < 0 || (teil[rk][si] && darf(P.leser, s, grp[rk][x].lid, grp[rk][x].buch)))))));
    const fest = R.map(() => new Array(S.length).fill(-1)); // fester Gruppenindex
    const hinweise = [];

    R.forEach((r, ri) => {
      const fx = (P.fix && P.fix[r]) || {};
      S.forEach((s, si) => {
        const f = fx[s.id];
        if (!f || !teil[ri][si]) return;
        let gi = -1;
        if (f.leser) gi = grp[ri].findIndex(g => g.lid === f.leser && g.buch === f.buch);
        if (gi < 0) gi = grp[ri].findIndex(g => g.buch === f.buch);
        if (gi < 0) hinweise.push({ art: 'fix', sid: s.id, runde: r, buch: f.buch });
        else fest[ri][si] = gi;
      });
    });
    // Festlegung in einem Block gilt für alle Runden des Blocks
    if (blockAktiv) R.forEach((r, ri) => S.forEach((s, si) => {
      const gi = fest[ri][si];
      if (gi >= 0 && grp[ri][gi].block) link[ri][gi].forEach((x, rk) => { if (x >= 0 && rk !== ri && fest[rk][si] < 0 && teil[rk][si]) fest[rk][si] = x; });
    }));

    // Kosten eines Kindes in Runde ri für Gruppe gi – Tabelle einmal vorberechnet
    // (ein Wunsch zählt rundenübergreifend, s. wunschPunkte)
    const K = R.map((r, ri) => S.map(s => grp[ri].map(g => wunschPunkte(s, r, g.buch, P.einst))));
    function kosten(si, ri, gi) {
      return gi < 0 ? OHNE_PLATZ : K[ri][si][gi];
    }

    // weiche Zusatzziele: Mischen und Freunde
    const mix = P.einst.mischen || {};
    const mixAktiv = mix.art === 'klasse' || mix.art === 'jahrgang';
    const capMax = Math.max(1, ...grp.map(gs => Math.max(0, ...gs.filter(g => !g.unb).map(g => g.cap))));
    const wMix = mixAktiv ? (mix.staerke === 'stark' ? 0.9 : 0.25) / (4 * capMax + 2) : 0;
    const klassenListe = [], cls = S.map(s => {
      const k = mix.art === 'jahrgang' ? String(parseInt(s.klasse, 10) || s.klasse) : String(s.klasse);
      let i = klassenListe.indexOf(k); if (i < 0) { klassenListe.push(k); i = klassenListe.length - 1; } return i;
    });
    const C = klassenListe.length;
    const kc = mixAktiv ? grp.map(gs => gs.map(() => new Array(C).fill(0))) : null;
    const fStufe = P.einst.freunde || 'leicht';
    // „stark“ muss gegen quadrierte Punkte über mehrere Runden ankommen: ein Rangschritt kostet bei einem Kind
    // mit (Runden−1)·3 Punkten aus den anderen Runden etwa 2·(Runden−1)·3+1 – „stark“ liegt knapp darüber.
    const wF = fStufe === 'aus' ? 0 : (fStufe === 'stark' ? 2 * (R.length - 1) * 3 + 2 : 0.4);
    const paare = [], paareVon = S.map(() => []);
    if (wF > 0) {
      const idx = {}; S.forEach((s, si) => { idx[s.id] = si; });
      const schon = {};
      S.forEach((s, si) => {
        [['mit', -wF], ['ohne', wF]].forEach(([art, w]) => (s[art] || []).forEach(id => {
          const sj = idx[id]; if (sj === undefined || sj === si) return;
          const key = Math.min(si, sj) + '|' + Math.max(si, sj);
          if (schon[key] !== undefined) return;
          schon[key] = paare.length; paare.push({ a: si, b: sj, w });
          paareVon[si].push(paare.length - 1); paareVon[sj].push(paare.length - 1);
        }));
      });
    }
    const freundAktiv = paare.length > 0;
    const sozAktiv = mixAktiv || freundAktiv;
    let sozAn = false;                  // Phase 1: nur Wünsche · Phase 2: auch Freunde/Mischen
    let grenze = null, wunschJetzt = 0; // Phase 2: Wunsch-Punkte dürfen nicht schlechter werden

    const A = R.map(() => new Array(S.length).fill(-1));
    function kindWert(si) {
      let c = 0, any = false;
      for (let ri = 0; ri < nR; ri++) if (teil[ri][si]) { c += kosten(si, ri, A[ri][si]); any = true; }
      return any ? c * c : 0;
    }
    function buchAnders(si, ri, gi) { // gleiches Angebot in anderer Runde? (innerhalb eines Blocks erlaubt)
      if (gi < 0 || !rg.keinDoppelt) return true;
      const g = grp[ri][gi], b = g.buch;
      for (let rj = 0; rj < nR; rj++) {
        if (rj === ri || A[rj][si] < 0) continue;
        const h = grp[rj][A[rj][si]];
        if (h.buch !== b) continue;
        if (g.block && h.block && h.lid === g.lid) continue;
        return false;
      }
      return true;
    }
    function setze(si, ri, gi) {
      const alt = A[ri][si];
      if (alt >= 0) { const m = grp[ri][alt].mit; m.splice(m.indexOf(si), 1); if (mixAktiv) kc[ri][alt][cls[si]]--; }
      A[ri][si] = gi;
      if (gi >= 0) { grp[ri][gi].mit.push(si); if (mixAktiv) kc[ri][gi][cls[si]]++; }
    }
    function sqG(ri, gi) { const g = grp[ri][gi], n = g.mit.length; return AUSGLEICH * n * n + (n > g.cap ? UEBER * (n - g.cap) : 0); }
    function paarWert(p) {
      const { a, b, w } = paare[p]; let t = 0;
      for (let ri = 0; ri < nR; ri++) if (A[ri][a] >= 0 && A[ri][a] === A[ri][b]) t += w;
      return t;
    }
    // weiche Ziele für betroffene Kinder (Freunde) und Gruppen (Mischen)
    function soz(kids, gs) {
      let t = 0;
      if (mixAktiv) {
        const gesehen = new Set();
        gs.forEach(([ri, gi]) => {
          if (gi < 0) return;
          const k = ri * 100000 + gi; if (gesehen.has(k)) return; gesehen.add(k);
          const z = kc[ri][gi]; for (let c = 0; c < C; c++) t += wMix * z[c] * z[c];
        });
      }
      if (freundAktiv) {
        const gesehen = new Set();
        kids.forEach(si => paareVon[si].forEach(p => { if (!gesehen.has(p)) { gesehen.add(p); t += paarWert(p); } }));
      }
      return t;
    }
    function sozAlle() {
      if (!sozAn) return 0;
      const gs = []; grp.forEach((g, ri) => g.forEach((_, gi) => gs.push([ri, gi])));
      let t = soz([], gs);
      if (freundAktiv) paare.forEach((_, p) => { t += paarWert(p); });
      return t;
    }

    // Startlösung: feste zuerst, dann in Würfel-Reihenfolge bestmöglich
    R.forEach((r, ri) => S.forEach((s, si) => { if (fest[ri][si] >= 0) setze(si, ri, fest[ri][si]); }));
    const reihe = mischen(S.map((_, i) => i), rnd);
    for (let ri = 0; ri < nR; ri++) {
      for (const si of reihe) {
        if (!teil[ri][si] || fest[ri][si] >= 0 || A[ri][si] >= 0) continue;
        let best = -1, bw = Infinity;
        grp[ri].forEach((g, gi) => {
          if (g.mit.length >= g.cap || !ok[ri][gi][si] || !buchAnders(si, ri, gi)) return;
          if (g.block && !link[ri][gi].every((x, rk) => x < 0 || rk === ri || (A[rk][si] < 0 && fest[rk][si] < 0 && grp[rk][x].mit.length < grp[rk][x].cap))) return;
          const w = kosten(si, ri, gi) + g.mit.length * 0.05 + rnd() * 0.01;
          if (w < bw) { bw = w; best = gi; }
        });
        if (best >= 0) {
          if (grp[ri][best].block) link[ri][best].forEach((x, rk) => { if (x >= 0) setze(si, rk, x); });
          else setze(si, ri, best);
        }
      }
    }

    // Wechsel in einen Block oder aus einem Block heraus: alle Runden des Blocks gemeinsam
    function blockZug(si, ri, gj) {
      const alt = A.map(a => a[si]);
      const neu = alt.slice();
      if (grp[ri][gj].block) link[ri][gj].forEach((x, rk) => { if (x >= 0) neu[rk] = x; });
      else neu[ri] = gj;
      const leer = new Set();
      for (let rk = 0; rk < nR; rk++) { // alte Blöcke, die nicht mehr vollständig sind, ganz verlassen
        const a = alt[rk]; if (a < 0 || !grp[rk][a].block) continue;
        const Lk = link[rk][a];
        if (!Lk.every((x, rr) => x < 0 || neu[rr] === x)) Lk.forEach((x, rr) => { if (x >= 0 && neu[rr] === x) { neu[rr] = -1; leer.add(rr); } });
      }
      const runden = [];
      for (let rk = 0; rk < nR; rk++) if (neu[rk] !== alt[rk]) runden.push(rk);
      if (!runden.length) return null;
      for (const rk of runden) {
        if (fest[rk][si] >= 0 || !teil[rk][si]) return null;
        const x = neu[rk];
        if (x >= 0 && (grp[rk][x].mit.length >= grp[rk][x].cap || !ok[rk][x][si])) return null;
      }
      const gs = []; runden.forEach(rk => grp[rk].forEach((_, gi) => gs.push([rk, gi])));
      const lokal = () => { let t = kindWert(si); gs.forEach(([rk, gi]) => { t += sqG(rk, gi); }); if (sozAn) t += soz([si], gs); return t; };
      const vor = lokal();
      runden.forEach(rk => setze(si, rk, neu[rk]));
      leer.forEach(rk => { // frei gewordene Runde: bestes einzelnes Angebot
        let best = -1, bw = Infinity;
        grp[rk].forEach((h, hi) => {
          if (h.block || h.mit.length >= h.cap || !ok[rk][hi][si] || !buchAnders(si, rk, hi)) return;
          const w = kosten(si, rk, hi) + h.mit.length * 0.05;
          if (w < bw) { bw = w; best = hi; }
        });
        if (best >= 0) setze(si, rk, best);
      });
      const zurueck = () => runden.forEach(rk => setze(si, rk, alt[rk]));
      for (let rk = 0; rk < nR; rk++) if (A[rk][si] >= 0 && !buchAnders(si, rk, A[rk][si])) { zurueck(); return null; }
      return { delta: lokal() - vor, rueck: zurueck };
    }

    // Verbessern (simulierte Abkühlung)
    const beweglich = R.map((_, ri) => S.map((_, si) => si).filter(si => teil[ri][si] && fest[ri][si] < 0));
    function gesamt() {
      let t = 0;
      S.forEach((_, si) => { t += kindWert(si); });
      grp.forEach((gs, ri) => gs.forEach((g, gi) => { const n = g.mit.length; t += AUSGLEICH * n * n + (n > g.cap ? UEBER * (n - g.cap) : 0); }));
      if (sozAn) t += sozAlle();
      return t;
    }
    let aktuell = gesamt(), bester = aktuell, besteA = A.map(a => a.slice());

    function abkuehlen(iters, T0, T1) {
      for (let it = 0; it < iters; it++) {
        const T = T0 * Math.pow(T1 / T0, it / iters);
        const ri = Math.floor(rnd() * nR);
        const bw = beweglich[ri];
        if (!bw.length || !grp[ri].length) continue;
        const si = bw[Math.floor(rnd() * bw.length)];
        const gi = A[ri][si];
        let delta, rueck;
        let kids = [si], wb = grenze === null ? 0 : kindWert(si);

        if (nR > 1 && rnd() < 0.2) {
          // Angebote eines Kindes zwischen zwei Runden tauschen
          let rj = Math.floor(rnd() * (nR - 1)); if (rj >= ri) rj++;
          const gk = A[rj][si];
          if (gi < 0 || gk < 0 || fest[rj][si] >= 0 || !teil[rj][si]) continue;
          if (blockAktiv && (grp[ri][gi].block || grp[rj][gk].block)) continue;
          const bi = grp[ri][gi].buch, bk = grp[rj][gk].buch;
          const zi = grp[ri].map((g, x) => x).filter(x => grp[ri][x].buch === bk && grp[ri][x].mit.length < grp[ri][x].cap && ok[ri][x][si] && !grp[ri][x].block);
          const zk = grp[rj].map((g, x) => x).filter(x => grp[rj][x].buch === bi && grp[rj][x].mit.length < grp[rj][x].cap && ok[rj][x][si] && !grp[rj][x].block);
          if (!zi.length || !zk.length) continue;
          const ni = zi[Math.floor(rnd() * zi.length)], nk = zk[Math.floor(rnd() * zk.length)];
          const gs = sozAn ? [[ri, gi], [ri, ni], [rj, gk], [rj, nk]] : null;
          let vor = kindWert(si) + sqG(ri, gi) + sqG(ri, ni) + sqG(rj, gk) + sqG(rj, nk);
          if (sozAn) vor += soz([si], gs);
          setze(si, ri, ni); setze(si, rj, nk);
          let nach = kindWert(si) + sqG(ri, gi) + sqG(ri, ni) + sqG(rj, gk) + sqG(rj, nk);
          if (sozAn) nach += soz([si], gs);
          delta = nach - vor;
          rueck = () => { setze(si, ri, gi); setze(si, rj, gk); };
        } else {
          const gj = Math.floor(rnd() * (grp[ri].length + 1)) - 1; // -1 = ohne Platz (nicht sinnvoll)
          if (gj === gi || gj < 0) continue;
          if (blockAktiv && (grp[ri][gj].block || (gi >= 0 && grp[ri][gi].block))) {
            const z = blockZug(si, ri, gj);
            if (!z) continue;
            delta = z.delta; rueck = z.rueck;
          } else {
            const ziel = grp[ri][gj];
            if (!ok[ri][gj][si] || !buchAnders(si, ri, gj)) continue;
            if (ziel.mit.length < ziel.cap) {
              const gs = sozAn ? [[ri, gi], [ri, gj]] : null;
              let vor = kindWert(si) + (gi >= 0 ? sqG(ri, gi) : 0) + sqG(ri, gj);
              if (sozAn) vor += soz([si], gs);
              setze(si, ri, gj);
              let nach = kindWert(si) + (gi >= 0 ? sqG(ri, gi) : 0) + sqG(ri, gj);
              if (sozAn) nach += soz([si], gs);
              delta = nach - vor;
              rueck = () => setze(si, ri, gi);
            } else {
              const kand = ziel.mit.filter(t => fest[ri][t] < 0 && (gi < 0 || ok[ri][gi][t]));
              if (!kand.length) continue;
              const tj = kand[Math.floor(rnd() * kand.length)];
              if (grenze !== null) { kids = [si, tj]; wb += kindWert(tj); }
              const gs = sozAn ? [[ri, gi], [ri, gj]] : null;
              let vor = kindWert(si) + kindWert(tj);
              if (sozAn) vor += soz([si, tj], gs);
              setze(tj, ri, -1); setze(si, ri, gj);
              if (gi >= 0 && !buchAnders(tj, ri, gi)) { setze(si, ri, gi); setze(tj, ri, gj); continue; }
              setze(tj, ri, gi);
              let nach = kindWert(si) + kindWert(tj);
              if (sozAn) nach += soz([si, tj], gs);
              delta = nach - vor;
              rueck = () => { setze(si, ri, -1); setze(tj, ri, gj); setze(si, ri, gi); };
            }
          }
        }
        let dw = 0;
        if (grenze !== null) { dw = kids.reduce((a, k) => a + kindWert(k), 0) - wb; if (wunschJetzt + dw > grenze + 1e-9) { rueck(); continue; } }
        if (delta <= 0 || rnd() < Math.exp(-delta / T)) {
          aktuell += delta; wunschJetzt += dw;
          if (aktuell < bester - 1e-9) { bester = aktuell; besteA = A.map(a => a.slice()); }
        } else rueck();
      }
    }
    function wunschSumme() { let t = 0; S.forEach((_, si) => { t += kindWert(si); }); return t; }
    function laden(B) {
      grp.forEach(gs => gs.forEach(g => { g.mit = []; }));
      if (mixAktiv) kc.forEach(gs => gs.forEach(z => z.fill(0)));
      for (let ri = 0; ri < nR; ri++) S.forEach((_, si) => { A[ri][si] = -1; if (B[ri][si] >= 0) setze(si, ri, B[ri][si]); });
    }

    // Starttemperatur wächst mit den Runden (quadrierte Summe über mehr Runden = größere Schritte); bei 1–2 Runden wie bisher
    const T0 = global.__T0 || (nR <= 2 ? 3 : 3 * (nR - 1) * (nR - 1));
    abkuehlen(Math.max(20000, 260 * S.length * nR), T0, 0.02);
    laden(besteA);
    verfeinern();
    besteA = A.map(a => a.slice());
    if (sozAktiv || blockAktiv) {
      // Feinschliff mit allen Zielen (Freunde, Mischen, Blöcke), danach noch einmal exakt nachbessern.
      // Obergrenze sind die Wunsch-Punkte aus Phase 1 – außer bei „Freunde stark“ (dort darf ein Wunsch weichen).
      sozAn = sozAktiv;
      wunschJetzt = wunschSumme();
      grenze = freundAktiv && P.einst.freunde === 'stark' ? null : wunschJetzt;
      aktuell = bester = gesamt();
      abkuehlen(Math.max(8000, 80 * S.length * nR), Math.max(0.4, wF), 0.005);
      laden(besteA);
      verfeinern();
      besteA = A.map(a => a.slice());
    }

    /* Exakte Nachbesserung: Für jede Runde wird – bei festgehaltenen anderen Runden – die beste
       Verteilung als Min-Cost-Flow berechnet (findet auch lange Tauschketten über volle Gruppen).
       Plätze je Gruppe, Zielgruppen (keine Kante), „kein Angebot doppelt“ und – falls an – das Mischen
       (Klassen-Zwischenknoten mit steigenden Kosten) gelten. Kinder in Blöcken bleiben, wo sie sind.
       Abwechselnd, bis sich nichts mehr verbessert (bewertet mit allen Zielen). */
    function verfeinern() {
      let alt = gesamt();
      for (let pass = 0; pass < 8; pass++) {
        let besser = false;
        for (let ri = 0; ri < nR; ri++) {
          const f = flussRunde(ri);
          if (!f) continue;
          const vorher = f.st.map(si => A[ri][si]);
          f.neu.forEach((gi, k) => setze(f.st[k], ri, gi));
          const w = gesamt();
          if (w < alt - 1e-9 && (grenze === null || wunschSumme() <= grenze + 1e-9)) { alt = w; besser = true; } else f.st.forEach((si, k) => setze(si, ri, vorher[k]));
        }
        if (!besser) break;
      }
    }
    function flussRunde(ri) {
      const mx = sozAn && mixAktiv;
      const st = beweglich[ri].filter(si => !(blockAktiv && A[ri][si] >= 0 && grp[ri][A[ri][si]].block));
      const n = st.length, G = grp[ri].length;
      if (!n || !G) return null;
      const inSt = new Set(st);
      const festN = new Array(G).fill(0);
      const festK = mx ? grp[ri].map(() => new Array(C).fill(0)) : null;
      S.forEach((_, si) => {
        if (!teil[ri][si] || inSt.has(si) || A[ri][si] < 0) return;
        festN[A[ri][si]]++; if (mx) festK[A[ri][si]][cls[si]]++;
      });
      const knG = gi => 1 + n + gi;                       // Gruppenknoten
      const knK = (gi, c) => 1 + n + G + gi * C + c;      // Klassenknoten je Gruppe (nur beim Mischen)
      const N = n + G + (mx ? G * C : 0) + 2, src = 0, snk = N - 1;
      const adj = Array.from({ length: N }, () => []);
      const kante = (u, v, cost) => {
        const a = { to: v, cap: 1, cost, rev: null }, b = { to: u, cap: 0, cost: -cost, rev: a };
        a.rev = b; adj[u].push(a); adj[v].push(b);
      };
      st.forEach((si, k) => {
        const u = 1 + k;
        kante(src, u, 0);
        let co = 0; const andere = new Set();
        for (let rj = 0; rj < nR; rj++) if (rj !== ri && teil[rj][si]) {
          co += kosten(si, rj, A[rj][si]);
          if (A[rj][si] >= 0) andere.add(grp[rj][A[rj][si]].buch);
        }
        for (let gi = 0; gi < G; gi++) {
          if (!ok[ri][gi][si]) continue;                               // Zielgruppe passt nicht
          if (blockAktiv && grp[ri][gi].block) continue;               // Blöcke nur über die Abkühlung
          if (rg.keinDoppelt && andere.has(grp[ri][gi].buch)) continue; // Angebot schon in anderer Runde
          const c = co + kosten(si, ri, gi);
          kante(u, mx ? knK(gi, cls[si]) : knG(gi), c * c + rnd() * 1e-4); // Würfel bei Gleichstand
        }
        const c0 = co + OHNE_PLATZ;
        kante(u, snk, c0 * c0);
      });
      if (mx) for (let gi = 0; gi < G; gi++) for (let c = 0; c < C; c++)
        for (let k = festK[gi][c]; k <= grp[ri][gi].cap; k++) kante(knK(gi, c), knG(gi), wMix * (2 * k + 1));
      for (let gi = 0; gi < G; gi++) {
        for (let k = festN[gi]; k < grp[ri][gi].cap; k++) kante(knG(gi), snk, AUSGLEICH * (2 * k + 1));
        // ein Notplatz (Plätze + 1) – nur, wenn ein Kind sonst gar keinen Platz hätte
        if (rg.notplatz) kante(knG(gi), snk, AUSGLEICH * (2 * Math.max(grp[ri][gi].cap, festN[gi]) + 1) + UEBER);
      }
      // kürzeste Wege mit Potentialen (Dijkstra, alle Startkosten ≥ 0)
      const h = new Array(N).fill(0);
      for (let f = 0; f < n; f++) {
        const dist = new Array(N).fill(Infinity), pe = new Array(N).fill(null), pv = new Array(N).fill(-1), fertig = new Array(N).fill(false);
        dist[src] = 0;
        for (;;) {
          let u = -1, best = Infinity;
          for (let v = 0; v < N; v++) if (!fertig[v] && dist[v] < best) { best = dist[v]; u = v; }
          if (u < 0) break;
          fertig[u] = true;
          for (const e of adj[u]) {
            if (e.cap <= 0) continue;
            const nd = dist[u] + e.cost + h[u] - h[e.to];
            if (nd < dist[e.to] - 1e-12) { dist[e.to] = nd; pe[e.to] = e; pv[e.to] = u; }
          }
        }
        if (dist[snk] === Infinity) return null;
        for (let v = 0; v < N; v++) if (dist[v] < Infinity) h[v] += dist[v];
        for (let v = snk; v !== src; v = pv[v]) { pe[v].cap -= 1; pe[v].rev.cap += 1; }
      }
      const neu = st.map((si, k) => {
        const e = adj[1 + k].find(x => x.to > n && x.to < snk && x.cap === 0 && x.rev.cap === 1);
        if (!e) return -1;
        return mx ? Math.floor((e.to - 1 - n - G) / C) : e.to - 1 - n;
      });
      return { st, neu };
    }

    const zuteilung = {};
    R.forEach((r, ri) => {
      zuteilung[r] = {};
      S.forEach((s, si) => {
        if (!teil[ri][si]) return;
        const gi = besteA[ri][si];
        zuteilung[r][s.id] = gi >= 0 ? grp[ri][gi].lid : null;
      });
    });
    return { zuteilung, hinweise };
  }

  /* Über welche Runden läuft ein Angebot? null = in jeder Runde einzeln (Standard).
     L.laeuft: 'alle' = durchgehend über alle Runden · [Runden-IDs] = nur/durchgehend in diesen Runden
     (eine Runde: nur dort angeboten; mehrere: ein Block – dieselbe Gruppe in allen diesen Runden). */
  function laeuftUeber(L, R) {
    if (!L || !L.laeuft) return null;
    if (L.laeuft === 'alle') return R.length > 1 ? R.slice() : null;
    if (Array.isArray(L.laeuft)) { const rs = R.filter(r => L.laeuft.includes(r)); return rs.length ? rs : null; }
    return null;
  }

  /* ---------- Teil 2: welche Gruppen finden statt? ---------- */
  function planen(P) {
    const rnd = zufall(P.einst.seed);
    const R = P.runden, S = P.schueler;
    const rg = regeln(P.einst);
    const LM = {}; P.leser.forEach(L => { LM[L.id] = L; });
    const capL = lid => kapazitaet(LM[lid], P.einst, S.length);
    const minL = lid => mindestzahl(LM[lid], P.einst);
    const G = {}, ausfall = {}, gesperrt = {}, kopieGesperrt = {}, versucht = {};
    R.forEach(r => { versucht[r] = new Set(); });
    const fixe = r => (P.fix && P.fix[r]) || {};
    const person = lid => { const L = LM[lid]; return L && L.name ? L.name.trim().toLowerCase() : ''; };
    const zielOk = (s, b) => zielPasst(zielVonBuch(P.leser, b), s.klasse);
    // Angebote über mehrere Runden (Blöcke): Runden des Blocks oder null (= in jeder Runde einzeln)
    const laeuft = L => laeuftUeber(L, R);
    const blockVonBuch = {};
    P.leser.forEach(L => { const bl = laeuft(L); if (L.buch && bl && bl.length >= 2 && !blockVonBuch[L.buch]) blockVonBuch[L.buch] = bl; });
    // Gruppe in allen Runden ihres Blocks entfernen
    function blockWeg(lid, r, eintrag) {
      const rs = G[r][lid] && G[r][lid].block ? R.filter(rr => G[rr][lid] && G[rr][lid].block) : [r];
      rs.forEach(rr => {
        const g = G[rr][lid]; if (!g) return;
        ausfall[rr].push(Object.assign({ leser: lid, buch: g.buch }, eintrag));
        if (eintrag.code === 'klein' && g.kopie) kopieGesperrt[rr].add(g.buch); else gesperrt[rr].add(g.buch);
        delete G[rr][lid];
      });
    }

    const nachfrageR = {};
    R.forEach(r => {
      G[r] = {}; ausfall[r] = []; gesperrt[r] = new Set(); kopieGesperrt[r] = new Set();
      // Nachfrage: wie viele (passende) SuS haben das Angebot überhaupt gewünscht (egal welcher Rang)?
      const nachfrage = nachfrageR[r] = {};
      S.forEach(s => { if (s.teilnahme[r] === false) return; (s.wuensche[r] || []).forEach(b => { if (zielOk(s, b)) nachfrage[b] = (nachfrage[b] || 0) + 1; }); });
      const festBuecher = new Set(Object.values(fixe(r)).map(f => f.buch));
      P.leser.forEach(L => {
        const bl = laeuft(L);
        const imBlock = bl && bl.length >= 2 && bl.includes(r);
        const m = imBlock ? 'auto' : ((L.modus && L.modus[r]) || 'auto');
        if (m === 'frei') return;
        if (m !== 'auto') { G[r][L.id] = { buch: m, kopie: m !== L.buch, fest: true }; return; }
        if (!L.buch) return;
        if (bl && !bl.includes(r)) return; // Angebot läuft in dieser Runde nicht – Leitung ist frei
        let n = nachfrage[L.buch] || 0;
        if (imBlock) { // Nachfrage für den ganzen Block: wer das Angebot in einer der Runden gewählt hat und überall teilnimmt
          n = S.filter(s => zielOk(s, L.buch) && bl.every(rr => s.teilnahme[rr] !== false) && bl.some(rr => (s.wuensche[rr] || []).includes(L.buch))).length;
        }
        if (rg.aufloesen && n < minL(L.id) && !festBuecher.has(L.buch) && !(imBlock && bl.some(rr => Object.values(fixe(rr)).some(f => f.buch === L.buch)))) {
          ausfall[r].push({ leser: L.id, buch: L.buch, anzahl: n, code: n === 0 ? 'nicht' : 'wenig', grund: n === 0 ? 'nicht gewählt' : 'nur ' + n + '× gewählt' });
          gesperrt[r].add(L.buch);
          return;
        }
        G[r][L.id] = imBlock ? { buch: L.buch, kopie: false, fest: false, block: true } : { buch: L.buch, kopie: false, fest: false };
      });
    });
    R.forEach(r => {
      // Eine Person (gleicher Name) leitet pro Runde nur eine Gruppe – das gefragtere Angebot bleibt (Blöcke zuerst)
      const nachfrage = nachfrageR[r];
      const proPerson = {};
      Object.keys(G[r]).forEach(lid => { const p = person(lid); if (p) (proPerson[p] = proPerson[p] || []).push(lid); });
      Object.values(proPerson).forEach(ids => {
        if (ids.length < 2) return;
        ids.sort((a, b) => (G[r][b].fest ? 1 : 0) - (G[r][a].fest ? 1 : 0) || (G[r][b].block ? 1 : 0) - (G[r][a].block ? 1 : 0) || (nachfrage[G[r][b].buch] || 0) - (nachfrage[G[r][a].buch] || 0));
        ids.slice(1).forEach(lid => {
          if (!G[r][lid]) return;
          const g = G[r][lid];
          blockWeg(lid, r, { anzahl: nachfrage[g.buch] || 0, code: 'person', grund: 'Lesekraft liest in dieser Runde schon ein anderes Buch', statt: G[r][ids[0]].buch });
        });
      });
    });

    // gleiche Leitung möglichst in allen Runden dasselbe Angebot; Leitungen ohne eigene Zielgruppe bevorzugt
    function waehleLeser(freie, r, b) {
      return freie.slice().sort((x, y) => {
        const px = R.some(r2 => r2 !== r && G[r2][x.id] && G[r2][x.id].buch === b) ? 0 : 1;
        const py = R.some(r2 => r2 !== r && G[r2][y.id] && G[r2][y.id].buch === b) ? 0 : 1;
        return px - py || (x.ziel ? 1 : 0) - (y.ziel ? 1 : 0);
      })[0];
    }
    // Runden, über die eine Kopie von Angebot b laufen muss (Block: alle Runden des Blocks, sonst nur r)
    function kopieRunden(r, b) {
      const lid = Object.keys(G[r]).find(l => G[r][l].buch === b && G[r][l].block);
      return lid ? R.filter(rr => G[rr][lid] && G[rr][lid].block) : [r];
    }
    function kopieAnlegen(GG, r, lid, b) {
      const rs = kopieRunden(r, b);
      rs.forEach(rr => { GG[rr][lid] = rs.length > 1 ? { buch: b, kopie: true, fest: false, block: true } : { buch: b, kopie: true, fest: false }; });
    }
    // Gesamtpunkte einer Verteilung (wie in zuteilen: Punkte je Kind über alle Runden, quadriert)
    function wert(e, GG) {
      let t = 0;
      S.forEach(s => {
        let c = 0;
        R.forEach(r => {
          if (!(s.id in e.zuteilung[r])) return;
          const l = e.zuteilung[r][s.id];
          if (!l) { c += OHNE_PLATZ_MIN; return; }
          c += wunschPunkte(s, r, GG[r][l].buch, P.einst);
        });
        t += c * c;
      });
      return t;
    }
    const plaetze = r => Object.keys(G[r]).reduce((a, l) => a + capL(l), 0);
    const proben = [];
    let erg;
    for (let runde = 0; runde < 60; runde++) {
      erg = zuteilen(P, G, zufall(P.einst.seed + 7919 * runde));
      let geaendert = false, stopp = false; // nach Änderung an einem Block: erst neu verteilen
      R.forEach(r => {
        if (stopp) return;
        const z = erg.zuteilung[r];
        const groesse = {};
        Object.keys(G[r]).forEach(l => { groesse[l] = 0; });
        Object.values(z).forEach(l => { if (l) groesse[l]++; });
        const fx = fixe(r);
        const mitFest = new Set();
        Object.keys(fx).forEach(sid => { if (z[sid]) mitFest.add(z[sid]); });

        // 1) zu kleine Gruppe auflösen (je Runde eine pro Durchgang)
        if (rg.aufloesen) {
          // nur auflösen, wenn die übrigen Gruppen danach noch genug Plätze für alle haben
          const teilnehmer = S.filter(s => s.teilnahme[r] !== false).length;
          // Block: gilt für alle Runden des Blocks (Festlegung in irgendeiner Runde schützt, Plätze in jeder Runde prüfen)
          const blockR = l => R.filter(rr => G[rr][l] && G[rr][l].block);
          const schutz = l => G[r][l].block ? blockR(l).some(rr => Object.keys(fixe(rr)).some(sid => erg.zuteilung[rr][sid] === l)) : mitFest.has(l);
          const reicht = l => (G[r][l].block ? blockR(l) : [r]).every(rr => plaetze(rr) - capL(l) >= S.filter(s => s.teilnahme[rr] !== false).length);
          const klein = Object.keys(G[r]).filter(l => !G[r][l].fest && groesse[l] < minL(l) && !schutz(l) && reicht(l));
          if (klein.length) {
            klein.sort((a, b) => groesse[a] - groesse[b] || (rnd() - 0.5));
            const l = klein[0], g = G[r][l];
            if (g.block) stopp = true;
            blockWeg(l, r, { anzahl: groesse[l], kopie: g.kopie, code: 'klein', grund: 'nur ' + groesse[l] + ' SuS in der Gruppe' });
            geaendert = true;
            return;
          }
        }
        if (!rg.kopien) return;
        // 2) freie Leitungen bekommen eine Kopie/Parallelgruppe eines überbuchten Angebots
        const freieIn = rs => P.leser.filter(L => rs.every(rr => {
          const belegt = new Set(Object.keys(G[rr]).map(person).filter(Boolean));
          return ((L.modus && L.modus[rr]) || 'auto') === 'auto' && !G[rr][L.id] && !belegt.has(person(L.id));
        }));
        const freie = freieIn([r]);
        if (!freie.length) return;
        const teilnehmer = S.filter(s => s.teilnahme[r] !== false).length;
        const platzFehlt = teilnehmer > plaetze(r);
        const aktiveBuecher = new Set(Object.values(G[r]).map(g => g.buch));
        const druck = {};
        S.forEach(s => {
          if (s.teilnahme[r] === false) return;
          const w = s.wuensche[r] || [];
          const b = w[0];
          if (!b || !aktiveBuecher.has(b) || kopieGesperrt[r].has(b) || !zielOk(s, b)) return;
          if (Object.keys(G[r]).some(l => G[r][l].buch === b && unbegrenzt(LM[l]))) return; // unbegrenzt: keine Kopie wegen Platzmangel
          const l = z[s.id];
          if (l && G[r][l] && G[r][l].buch === b) return;
          // hat das Angebot schon in einer anderen Runde? dann hilft eine Kopie nicht
          if (rg.keinDoppelt && R.some(r2 => r2 !== r && erg.zuteilung[r2][s.id] && G[r2][erg.zuteilung[r2][s.id]] && G[r2][erg.zuteilung[r2][s.id]].buch === b)) return;
          druck[b] = (druck[b] || 0) + 1;
        });
        // Kopie eines Blocks braucht eine Leitung, die in allen Runden des Blocks frei ist
        const freieFuer = x => { const rs = kopieRunden(r, x); return rs.length > 1 ? freieIn(rs) : freie; };
        const liste = Object.keys(druck).filter(x => freieFuer(x).length).sort((a, b) => druck[b] - druck[a] || (rnd() - 0.5));
        const b = liste[0];
        if (!b) return;
        const L = waehleLeser(freieFuer(b), r, b);
        if (druck[b] >= minL(L.id) || platzFehlt) {
          kopieAnlegen(G, r, L.id, b);
          geaendert = true;
          if (G[r][L.id].block) stopp = true;
        } else {
          // weniger offene Erstwünsche als die Mindestzahl: später als Probekopie testen
          liste.filter(x => !versucht[r].has(x)).forEach(x => proben.push({ r, b: x, druck: druck[x], freie: freieFuer(x) }));
        }
      });
      if (geaendert) continue;
      // 3) Probekopien: bleibt nur, wenn die Gruppe groß genug wird UND alle zusammen weniger Punkte haben
      proben.sort((a, b) => b.druck - a.druck);
      for (const p of proben.slice(0, 6)) {
        versucht[p.r].add(p.b);
        const L = waehleLeser(p.freie, p.r, p.b);
        const G2 = {}; R.forEach(r => { G2[r] = Object.assign({}, G[r]); });
        kopieAnlegen(G2, p.r, L.id, p.b);
        const e2 = zuteilen(P, G2, zufall(P.einst.seed + 7919 * runde + 31));
        const n = Object.values(e2.zuteilung[p.r]).filter(l => l === L.id).length;
        if (n >= minL(L.id) && wert(e2, G2) < wert(erg, G) - 1e-9) { R.forEach(r => { if (G2[r][L.id]) G[r][L.id] = G2[r][L.id]; }); geaendert = true; break; }
      }
      proben.length = 0;
      if (!geaendert) break;
    }

    // Ergebnis + Kennzahlen
    const gruppen = {}, hinweise = erg.hinweise.slice();
    R.forEach(r => {
      gruppen[r] = {};
      Object.keys(G[r]).forEach(l => { gruppen[r][l] = G[r][l].block ? { buch: G[r][l].buch, kopie: G[r][l].kopie, block: true } : { buch: G[r][l].buch, kopie: G[r][l].kopie }; });
      const teilnehmer = S.filter(s => s.teilnahme[r] !== false).length;
      if (teilnehmer > plaetze(r)) hinweise.push({ art: 'platz', runde: r, fehlt: teilnehmer - plaetze(r) });
    });
    return { gruppen, zuteilung: erg.zuteilung, ausfall, hinweise, seed: P.einst.seed, kennzahlen: kennzahlen(P, erg.zuteilung) };
  }

  /* Kennzahlen für Hinweise: Freundespaare und Mischung (Ø größter Anteil einer Klasse/eines Jahrgangs je Gruppe) */
  function kennzahlen(P, Z) {
    const R = P.runden, S = P.schueler, idx = {};
    S.forEach(s => { idx[s.id] = s; });
    const k = { mit: 0, mitZusammen: 0, ohne: 0, ohneZusammen: 0, mischung: null };
    const schon = new Set();
    S.forEach(s => [['mit', 'mitZusammen'], ['ohne', 'ohneZusammen']].forEach(([art, zus]) => (s[art] || []).forEach(id => {
      if (!idx[id] || id === s.id) return;
      const key = [s.id, id].sort().join('|'); if (schon.has(key)) return; schon.add(key);
      const gem = R.filter(r => Z[r] && Z[r][s.id] && Z[r][s.id] === Z[r][id]).length;
      k[art]++; if (gem) k[zus]++;
    })));
    const art = (P.einst.mischen || {}).art;
    const schl = s => art === 'jahrgang' ? String(parseInt(s.klasse, 10) || s.klasse) : String(s.klasse);
    let summe = 0, n = 0;
    R.forEach(r => {
      const gr = {};
      S.forEach(s => { const l = Z[r] && Z[r][s.id]; if (l) (gr[l] = gr[l] || []).push(schl(s)); });
      Object.values(gr).forEach(ks => {
        if (ks.length < 2) return;
        const z = {}; ks.forEach(x => { z[x] = (z[x] || 0) + 1; });
        summe += Math.max(...Object.values(z)) / ks.length; n++;
      });
    });
    k.mischung = n ? summe / n : null;
    return k;
  }

  /* Ein Wunsch zählt, egal in welcher Runde er erfüllt wird: Ein Angebot bekommt den besten Rang,
     den das Kind ihm in irgendeiner Runde gegeben hat. Bei gleichem Rang wird die Runde, in der
     es gewählt wurde, nur minimal bevorzugt (+0,05).
     Rang: 1,2,3 … = Wunsch · 0 = ohne Wahl · -1 = Notlösung · null = ohne Platz */
  function rang(s, r, buch) {
    if (!buch) return null;
    if (!(s.wuensche[r] || []).length) return 0;
    let best = Infinity;
    Object.keys(s.wuensche).forEach(rr => { const k = (s.wuensche[rr] || []).indexOf(buch); if (k >= 0 && k + 1 < best) best = k + 1; });
    return best === Infinity ? -1 : best;
  }
  function wunschPunkte(s, r, buch, einst) {
    if (!(s.wuensche[r] || []).length) return 0;
    let best = Infinity;
    Object.keys(s.wuensche).forEach(rr => {
      const k = (s.wuensche[rr] || []).indexOf(buch);
      if (k < 0) return;
      const p = (einst.punkte[k] !== undefined ? einst.punkte[k] : einst.notloesung) + (rr === r ? 0 : 0.05);
      if (p < best) best = p;
    });
    return best === Infinity ? einst.notloesung : best;
  }

  global.Verteilung = { unbegrenzt, planen, rang, zufall, wunschPunkte, regeln, kapazitaet, mindestzahl, zielPasst, darf, sperre, laeuftUeber, kennzahlen };
})(typeof window !== 'undefined' ? window : globalThis);
