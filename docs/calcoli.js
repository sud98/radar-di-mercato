// Gli stessi calcoli dei moduli Python (backtest.py, crashes.py, journal.py), rifatti per il telefono.
(() => {
'use strict';
const media = a => a.reduce((x, y) => x + y, 0) / a.length;
const mediana = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mobile = (c, n) => { const o = Array(c.length).fill(null); let s = 0; c.forEach((v, i) => { s += v; if (i >= n) s -= c[i - n]; if (i >= n - 1) o[i] = s / n; }); return o; };
const ribasso = a => { let top = -Infinity, dd = 0; for (const v of a) { top = Math.max(top, v); dd = Math.min(dd, v / top - 1); } return dd; };

const ORIZZONTI = [['1 settimana', 5], ['4 settimane', 20], ['12 settimane', 60], ['6 mesi', 126]];

function crolli(x, c, l, soglia, fin = 5, pausa = 20) {
  const n = c.length, r = i => c[i] / c[i - fin] - 1, ev = [];
  for (let i = fin; i < n;) {
    if (r(i) > soglia) { i++; continue; }
    let j = i;
    while (j + 1 < n && j + 1 < i + fin && r(j + 1) <= r(j)) j++;
    const prima = c[j - fin], px = c[j], bassi = l.slice(j + 1, j + 61);
    let rec = null;
    for (let k = j + 1; k < n; k++) if (c[k] >= prima) { rec = k - j; break; }
    ev.push({ x: x[j], calo: r(j), prima, px, dopo: ORIZZONTI.map(([, h]) => j + h < n ? c[j + h] / px - 1 : null),
      extra: bassi.length ? Math.min(...bassi) / px - 1 : null, rec });
    i = j + pausa;
  }
  const oriz = ORIZZONTI.map(([nome, h], k) => {
    const v = ev.map(e => e.dopo[k]).filter(z => z !== null), b = [];
    for (let i = 0; i + h < n; i++) b.push(c[i + h] / c[i] - 1);
    const pos = a => a.length ? a.filter(z => z > 0).length / a.length : null;
    return { nome, n: v.length, pos: pos(v), med: mediana(v), min: v.length ? Math.min(...v) : null, max: v.length ? Math.max(...v) : null, basePos: pos(b), baseMed: mediana(b) };
  });
  return { ev, oriz, recuperati: ev.length ? ev.filter(e => e.rec !== null).length / ev.length : null,
    giorni: mediana(ev.map(e => e.rec).filter(z => z !== null)), extra: mediana(ev.map(e => e.extra).filter(z => z !== null)) };
}

function backtest(x, o, c, veloce, lenta, costo, tassa = 0.26, capitale = 10000) {
  if (c.length <= lenta + 5) return null;
  const F = mobile(c, veloce), S = mobile(c, lenta);
  let cassa = capitale, az = 0, base = 0, perdite = 0, dentro = 0; const eq = [], op = [];
  let entr = null;
  for (let i = lenta; i < c.length; i++) {
    const vuole = F[i - 1] > S[i - 1]; if (vuole) dentro++;
    if (vuole && !az) { base = cassa; az = cassa * (1 - costo) / o[i]; cassa = 0; entr = { x: x[i], px: o[i] }; }
    else if (!vuole && az) {
      const netto = az * o[i] * (1 - costo), g = netto - base; let t = 0;
      if (g > 0) { t = Math.max(0, g - perdite) * tassa; perdite = Math.max(0, perdite - g); } else perdite -= g;
      cassa = netto - t; az = 0; op.push({ x1: entr.x, p1: entr.px, x2: x[i], p2: o[i], r: g / base });
    }
    eq.push(cassa + az * c[i]);
  }
  const n0 = capitale * (1 - costo) / o[lenta], bh = c.slice(lenta).map(v => v * n0), anni = (x.at(-1) - x[lenta]) / 365.25;
  const netto = (v, b, p) => { const w = v * (1 - costo); return w - Math.max(0, w - b - p) * tassa; };
  const stat = (curva, fin) => ({ fin, anno: (fin / capitale) ** (1 / anni) - 1, dd: ribasso(curva) });
  return { x: x.slice(lenta), eq, bh, op, regola: { ...stat(eq, az ? netto(eq.at(-1), base, perdite) : eq.at(-1)), vinte: op.length ? op.filter(q => q.r > 0).length / op.length : null, dentro: dentro / eq.length },
    tieni: stat(bh, netto(bh.at(-1), capitale, 0)) };
}

// capitale in euro, prezzi nella valuta del titolo; cambio = quanta valuta per 1 euro
function quantita(capitale, rischio, entrata, stop, cambio = 1) {
  const d = (entrata - stop) / cambio, p = entrata / cambio;
  if (!(p > 0 && d > 0 && capitale > 0)) return null;
  const q = Math.min(capitale * rischio / d, capitale / p);
  return { q, perdita: q * d, importo: q * p, quota: q * p / capitale };
}
window.Calcoli = { crolli, backtest, quantita, media, mediana };
})();
