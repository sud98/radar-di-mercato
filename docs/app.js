(() => {
'use strict';
const $ = s => document.querySelector(s), pagina = $('#pagina'), K = window.Calcoli, D = window.Dati;
const h = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = (v, d = 2) => v == null || !isFinite(v) ? 'n.d.' : v.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });
const pz = v => nf(v, v != null && Math.abs(v) < 10 ? 3 : 2);
const pc = (v, d = 1) => v == null || !isFinite(v) ? 'n.d.' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) * 100, d) + '%';
const quota = v => v == null ? 'n.d.' : nf(v * 100, 0) + '%';
const euro = (v, d = 0) => nf(v, d) + ' €';
const segno = v => v == null ? 'grigio' : v > 0 ? 'verde' : v < 0 ? 'rosso' : 'grigio';
const data = g => new Date(g * 864e5).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const dataIso = s => s ? s.split('-').reverse().join('/') : '';
const iso = g => new Date(g * 864e5).toISOString().slice(0, 10);
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const numero = s => { s = String(s).trim().replace(/\s/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return s === '' ? NaN : Number(s); };
const scrivi = v => v == null || !isFinite(v) ? '' : String(+v.toFixed(Math.abs(v) < 10 ? 4 : 2)).replace('.', ',');
const link = u => /^https?:\/\//i.test(u || '') ? u : null;
const tag = (t, c) => `<span class="t ${c}">${h(t)}</span>`;
const carta = (t, v, n, c) => `<div class="carta ${c}"><span>${h(t)}</span><b>${h(v)}</b><span>${h(n)}</span></div>`;
const box = (c, t, corpo = '') => `<div class="box ${c}"><b>${h(t)}</b>${corpo ? ' ' + corpo : ''}</div>`;
const voti = { 2: 'rosso', 1: 'arancio', 0: 'verde' }, tono = { green: 'verde', red: 'rosso', grey: 'grigio', orange: 'arancio', blue: 'blu' };
const pref = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('radar-' + k)); localStorage.setItem('radar-' + k, JSON.stringify(v)); } catch { return null; } };

const S = { sintesi: null, versioni: {}, filtro: null, vista: 'quadro', tk: null };
let giro = 0, grafici = [], avv;
const pulisci = () => { grafici.forEach(g => g.remove()); grafici = []; };
const avviso = t => { const a = $('#avviso'); a.textContent = t; a.classList.add('su'); clearTimeout(avv); avv = setTimeout(() => a.classList.remove('su'), 4500); };

// ---------------------------------------------------------------- giudizi sui numeri (come nella versione PC)
const G = {
  rsi: v => v == null ? ['grigio', ''] : v >= 70 ? ['rosso', 'Salito tanto e in fretta'] : v <= 30 ? ['arancio', 'Sceso tanto: può rimbalzare o continuare'] : ['verde', 'Zona normale'],
  vol: v => v == null ? ['grigio', ''] : v >= 2 ? ['blu', 'Molto alti: guarda le notizie'] : v >= 1.4 ? ['blu', 'Sopra la media'] : ['grigio', 'Normali'],
  mossa: v => v == null ? 'grigio' : v >= .1 ? 'arancio' : segno(v),
  max: v => v == null ? ['grigio', ''] : v >= -.03 ? ['verde', 'Vicino ai massimi'] : v <= -.4 ? ['rosso', 'Molto lontano dai massimi'] : v <= -.2 ? ['arancio', 'Lontano dai massimi'] : ['grigio', 'Distanza normale'],
  stato: s => ({ Forza: 'verde', 'Lieve forza': 'verde', Debolezza: 'rosso', 'Lieve debolezza': 'arancio' })[s] || 'grigio',
  trim(s) {
    if (!s) return ['grigio', 'n.d.', 'Data non disponibile'];
    const [g, m, a] = s.split('/').map(Number), n = Math.round((new Date(a, m - 1, g) - new Date(new Date().toDateString())) / 864e5);
    if (n < 0) return ['grigio', s, 'Già passata'];
    if (n <= 14) return ['rosso', s, (n === 0 ? 'Oggi' : n === 1 ? 'Domani' : `Tra ${n} giorni`) + ': il prezzo può saltare'];
    return n <= 30 ? ['arancio', s, `Tra ${n} giorni`] : ['grigio', s, 'Lontana'];
  },
};
const stato = r => r.st.replace(/^\S+\s/, '');
const umore = (s, neutro) => s > .2 ? tag('tono positivo', 'verde') : s < -.2 ? tag('tono negativo', 'rosso') : tag(neutro, 'grigio');
const notizie = (a, n = 99) => (a || []).slice(0, n).map(x => {
  const u = link(x.u), q = x.d ? new Date(x.d).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '';
  return `<div class="notizia">${u ? `<a href="${h(u)}" target="_blank" rel="noopener noreferrer">${h(x.t)}</a>` : `<b>${h(x.t)}</b>`}<div class="nota">${h([x.f, q].filter(Boolean).join(', '))} ${umore(x.s, 'tono neutro')}</div></div>`;
}).join('') || '<p class="vuoto">Nessuna notizia.</p>';

// ---------------------------------------------------------------- accesso e menu
const VOCI = [
  ['radar', 'Radar', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 12l6-6"/>'],
  ['mondo', 'Mondo', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'],
  ['titolo', 'Titolo', '<path d="M3 17l6-6 4 4 8-9M15 6h6v6"/>'],
  ['diario', 'Diario', '<path d="M6 3h13v18H6a2 2 0 01-2-2V5a2 2 0 012-2zM8 8h7M8 12h7"/>'],
  ['altro', 'Altro', '<path d="M4 7h16M4 12h16M4 17h16"/>'],
];
const vai = t => '#titolo-' + encodeURIComponent(t);
function menu(su) {
  $('#menu').hidden = false;
  $('#menu').innerHTML = VOCI.map(([id, n, i]) => `<a href="${h(id === 'titolo' && S.tk ? vai(S.tk) : '#' + id)}" ${id === su ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg>${n}</a>`).join('');
}
function accesso() {
  giro++; pulisci();
  $('#menu').hidden = true; $('#quando').textContent = '';
  pagina.innerHTML = `<form class="accesso" id="login"><h1>Entra nel tuo Radar</h1>
    <label>Email<input type="email" name="email" autocomplete="username" required></label>
    <label>Password<input type="password" name="pw" autocomplete="current-password" required></label>
    <button class="btn pieno">Entra</button><p class="col rosso" id="errore" role="alert"></p></form>`;
}

async function carica() {
  S.versioni = await D.versioni();
  S.sintesi = await D.leggi('sintesi');
  const q = S.versioni.sintesi;
  if (q) {
    const d = new Date(q), ore = (Date.now() - d) / 36e5;
    $('#quando').textContent = (ore > 30 ? 'Dati vecchi: ' : 'Dati: ') + d.toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
}
let ultimo = 0;
async function mostra() {
  const mio = ++giro;
  const hash = decodeURIComponent(location.hash.slice(1)) || 'radar', p = hash.split('-')[0];
  if (p === 'titolo' && hash.length > 7) { const t = hash.slice(7); if (t !== S.tk) { S.tk = t; S.vista = 'quadro'; } }
  const voce = VOCI.some(v => v[0] === p) ? p : 'radar';
  menu(voce);
  try {
    if (Date.now() - ultimo > 6e5) { await carica(); ultimo = Date.now(); }
    const html = await PAG[voce]();
    if (mio !== giro) return;
    pulisci(); pagina.innerHTML = html; DOPO[voce]?.();
  } catch (e) {
    if (mio !== giro) return;
    console.error(e); pulisci();
    pagina.innerHTML = box('rosso', 'Non riesco a leggere i dati.', 'Controlla la connessione e riprova.') + `<p class="nota">${h(e.message)}</p><button class="btn" data-az="ricarica">Riprova</button>`;
  }
}

// ---------------------------------------------------------------- RADAR
const PAG = {}, DOPO = {};
const FILTRI = {
  pericolo: ['Segnali di pericolo', r => r.sal === 2, 'rosso'], attivi: ["Da tenere d'occhio", r => r.att >= 2, 'blu'],
  forza: ['In forza', r => r.p >= 2, 'verde'], deboli: ['In debolezza', r => r.p <= -2, 'rosso'], caldi: ['Saliti in fretta', r => r.rsi >= 70, 'arancio'],
};
const senzaDati = () => box('blu', 'I dati non ci sono ancora.', 'Arrivano con il primo aggiornamento automatico. Puoi avviarlo dalla scheda Altro.');
function rigaTitolo(r, recente) {
  const s = stato(r), t = [];
  if (r.sal) t.push(tag(r.sal === 2 ? 'Pericolo' : 'Conti da controllare', voti[r.sal]));
  t.push(tag(s, G.stato(s)));
  if (r.rsi != null && (r.rsi >= 70 || r.rsi <= 30)) t.push(tag('RSI ' + nf(r.rsi, 0), G.rsi(r.rsi)[0]));
  if (r.vol >= 1.4) t.push(tag(`Volumi ${nf(r.vol, 1)}×`, 'blu'));
  if (r.att >= 2) t.push(tag(`${r.att} segnali`, 'blu'));
  if (r.nn >= 2 && Math.abs(r.sent) > .25) t.push(tag(r.sent > 0 ? 'Notizie positive' : 'Notizie negative', segno(r.sent)));
  if (r.g < recente - 5) t.push(tag('Dato del ' + data(r.g), 'arancio'));
  return `<a class="riga" href="${h(vai(r.t))}"><div><span class="tk">${h(r.t)}</span><span class="nm">${h(r.nome || '')}</span><div class="tag">${t.join('')}</div></div>
    <div class="num"><b class="${G.mossa(r.r1)}">${pc(r.r1)}</b><div class="nota">${pz(r.c)} ${h(r.val || '')}</div><div class="nota">4 sett. ${pc(r.r4)}</div></div></a>`;
}
PAG.radar = async () => {
  if (!S.sintesi) return senzaDati();
  const R = S.sintesi.righe, f = FILTRI[S.filtro], v = f ? R.filter(f[1]) : R, recente = Math.max(...R.map(x => x.g));
  return `<h1>Cosa guardare questa settimana</h1><div class="filtri">${Object.entries(FILTRI).map(([k, [n, fn, c]]) => { const q = R.filter(fn).length; return `<button class="${q ? c : 'grigio'}" data-az="filtro" data-v="${k}" aria-pressed="${S.filtro === k}"><b>${q}</b>${n}</button>`; }).join('')}</div>
    <p class="nota">${f ? `${v.length} su ${R.length}. Tocca di nuovo il riquadro per vederli tutti.` : 'La percentuale è degli ultimi 5 giorni di borsa. In cima i titoli con più segnali. Tocca un riquadro per filtrare.'}</p>
    ${S.sintesi.mancanti?.length ? box('arancio', 'Senza dati:', h(S.sintesi.mancanti.join(', ')) + '. Controlla che il ticker sia giusto.') : ''}
    <div class="lista">${v.map(r => rigaTitolo(r, recente)).join('') || '<p class="vuoto">Nessun titolo in questo gruppo.</p>'}</div>`;
};

// ---------------------------------------------------------------- MONDO
PAG.mondo = async () => {
  const m = await D.leggi('mondo'); if (!m) return senzaDati();
  const mia = new Set((S.sintesi?.righe || []).map(r => r.t));
  const quot = q => { const s = `${h(q.t)} ${q.r1 == null ? '' : pc(q.r1)}`; return mia.has(q.t) ? `<a class="t ${G.mossa(q.r1)}" href="${h(vai(q.t))}">${s}</a>` : `<span class="t ${G.mossa(q.r1)}">${s}</span>`; };
  return `<h1>È successo questo, tieni d'occhio questi titoli</h1>${m.temi.map(t => `<section><h2>${h(t.nome)}</h2><div class="tag">${tag(`${t.n} ${t.n === 1 ? 'notizia' : 'notizie'}`, 'blu')}${umore(t.s, 'tono misto')}</div>
    <p style="margin-top:8px">${h(t.perche)}</p><div class="tag">${t.titoli.map(quot).join('')}</div>
    <details style="margin-top:8px"><summary>Leggi le notizie</summary>${notizie(t.news)}</details></section>`).join('')}
  <h2>Tutte le notizie</h2><details><summary>Vedi le ultime ${m.news.length}</summary>${notizie(m.news)}</details>
  <p class="nota">Le percentuali sono dell'ultima settimana. I titoli sottolineati sono nella tua watchlist: toccali per aprirli.</p>`;
};

// ---------------------------------------------------------------- TITOLO
let T = null;
const LINEE = { m20: ['Media 20', 'blu'], m50: ['Media 50', 'arancio'], m200: ['Media 200', 'grigio'], liv: ['Supporti e resistenze', 'verde'], tr: ['Tendenza', 'blu'], ob: ['Obiettivi analisti', 'verde'], st: ['Stop indicativo', 'arancio'] };
const accese = () => new Set(pref('linee') || ['m50', 'm200', 'liv', 'tr']);
const mld = (v, c) => v == null ? 'n.d.' : (Math.abs(v) >= 1e9 ? nf(v / 1e9, 1) + ' mld ' : nf(v / 1e6, 0) + ' mln ') + (c || '');
PAG.titolo = async () => {
  const R = S.sintesi?.righe || []; if (!R.length) return senzaDati();
  S.tk ||= R[0].t;
  const tk = S.tk, d = await D.leggi(tk);
  if (tk === S.tk) T = d;
  const testa = `<label>Titolo<select id="scegli">${[...new Set([...R.map(r => r.t), tk])].sort().map(t => { const r = R.find(x => x.t === t); return `<option value="${h(t)}" ${t === tk ? 'selected' : ''}>${h(t)}${r?.nome ? ', ' + h(r.nome) : ''}</option>`; }).join('')}</select></label><div style="height:14px"></div>`;
  if (!d) return testa + box('arancio', `Nessun dato per ${tk}.`, "Se l'hai appena aggiunto, arriva con il prossimo aggiornamento.");
  return testa + `<div class="seg">${[['quadro', 'Analisi'], ['crolli', 'Crolli'], ['backtest', 'Backtest']].map(([k, n]) => `<button data-az="vista" data-v="${k}" aria-pressed="${S.vista === k}">${n}</button>`).join('')}</div>${VISTE[S.vista](d)}`;
};
DOPO.titolo = () => { if (T) ({ quadro: grafico, crolli: calcolaCrolli, backtest: calcolaBt })[S.vista](); };

function carteTitolo(d) {
  const r = d.riga, s = stato(r), tr = G.trim(d.trim);
  return [carta('Salute', ['Nessun pericolo', 'Attenzione', 'Pericolo'][r.sal], d.bil_ok ? `${d.rischi.length} ${d.rischi.length === 1 ? 'segnale' : 'segnali'}` : 'Bilancio non disponibile', voti[r.sal]),
    carta('Andamento', s, `Punteggio ${r.p > 0 ? '+' : ''}${r.p}`, G.stato(s)), carta('Ultima settimana', pc(r.r1), `4 settimane: ${pc(r.r4)}`, G.mossa(r.r1)),
    carta('RSI', nf(r.rsi, 0), G.rsi(r.rsi)[1], G.rsi(r.rsi)[0]), carta('Volumi', r.vol == null ? 'n.d.' : nf(r.vol, 1) + '× la media', G.vol(r.vol)[1], G.vol(r.vol)[0]),
    carta("Dai massimi dell'anno", pc(r.max, 0), G.max(r.max)[1], G.max(r.max)[0]), carta('Trimestrale', tr[1], tr[2], tr[0])].join('');
}
function carteAnalisti(d) {
  const r = d.riga, o = d.outl || {}, tg = o.targets, [gi, gt, gn] = d.giud, A = [];
  if (tg?.mean) { const u = tg.mean / r.c - 1; A.push(carta('Obiettivo medio a 12 mesi', pz(tg.mean), `${pc(u, 0)}, da ${pz(tg.low)} a ${pz(tg.high)}`, u > .1 ? 'verde' : u < -.05 ? 'rosso' : 'grigio')); }
  if (gn) { const q = o.recs; A.push(carta('Giudizio medio', gi, `${gn} analisti: ${q.strongBuy + q.buy} comprare, ${q.hold} tenere, ${q.sell + q.strongSell} vendere`, tono[gt])); }
  for (const [k, n] of [['0y', "quest'anno"], ['+1y', "l'anno prossimo"]]) {
    const e = o.eps?.[k]; if (e?.avg == null) continue;
    A.push(carta(`Utile per azione ${n}`, `${nf(e.avg)} ${e.currency || ''}`, [e.avg < 0 ? 'In perdita' : '', e.growth != null ? pc(e.growth, 0) + " sull'anno prima" : ''].filter(Boolean).join(', '), e.avg < 0 || e.growth < 0 ? 'rosso' : e.growth > .05 ? 'verde' : 'grigio'));
  }
  const rv = o.rev?.['0y']; if (rv?.avg) A.push(carta("Ricavi quest'anno", mld(rv.avg, rv.currency), rv.growth != null ? pc(rv.growth, 0) + " sull'anno prima" : '', rv.growth > .03 ? 'verde' : rv.growth < 0 ? 'rosso' : 'grigio'));
  if (d.trend) A.push(carta('Tendenza ultimi 6 mesi', pc(d.trend.anno, 0) + " l'anno", d.trend.r2 > .6 ? 'Il prezzo la segue bene' : 'Irregolare, poco affidabile', d.trend.anno > .05 ? 'verde' : d.trend.anno < -.05 ? 'rosso' : 'grigio'));
  if (d.res[0]) A.push(carta('Resistenza più vicina', pz(d.res[0][0]), pc(d.res[0][0] / r.c - 1) + ' dal prezzo', 'rosso'));
  if (d.sup[0]) A.push(carta('Supporto più vicino', pz(d.sup[0][0]), pc(d.sup[0][0] / r.c - 1) + ' dal prezzo', 'verde'));
  return `<div class="carte">${A.join('')}</div>${tg?.mean && tg.mean < r.c ? box('arancio', "Il prezzo è già sopra l'obiettivo medio degli analisti.") : ''}${gn && gn < 5 ? box('arancio', gn === 1 ? 'Solo 1 analista segue il titolo:' : `Solo ${gn} analisti seguono il titolo:`, 'stime poco affidabili.') : ''}`;
}
const VISTE = {
  quadro(d) {
    const r = d.riga, on = accese();
    return `<h1>${h(r.nome || r.t)}: ${pz(r.c)} ${h(r.val || '')}</h1><div class="carte">${carteTitolo(d)}</div>
      ${d.rischi.length ? box(voti[r.sal], r.sal === 2 ? 'Segnali di pericolo' : 'Da controllare', `<ul>${d.rischi.map(([g, t, p]) => `<li><b class="col ${voti[g]}">${h(t)}.</b> ${h(p)}</li>`).join('')}</ul>`)
        : box('verde', 'Nessun segnale di pericolo.', d.bil_ok ? '' : 'Bilancio non disponibile: controllati solo prezzi e notizie.')}
      <h2>Grafico dell'ultimo anno</h2><div class="linee">${Object.entries(LINEE).map(([k, [n, c]]) => `<button class="${c}" data-az="linea" data-v="${k}" aria-pressed="${on.has(k)}">${n}</button>`).join('')}</div>
      <div id="grafico"></div><p class="nota">Sotto il prezzo ci sono i volumi e l'RSI. La parte tratteggiata della tendenza mostra dove arriverebbe il prezzo se il ritmo restasse uguale: non è una previsione.</p>
      <h2>Analisti e tendenza</h2>${carteAnalisti(d)}
      <div class="due"><section><h2>Perché questo giudizio</h2><ul class="motivi">${d.motivi.map(([p, t]) => `<li class="${segno(p)}"><b>${p > 0 ? 'A favore' : p < 0 ? 'Contro' : 'Nota'}:</b> ${h(t)}</li>`).join('') || '<li>Nessun segnale particolare.</li>'}</ul>
      <p class="nota" style="margin-top:10px">Stop indicativo: ${pz(r.stop)}. Sotto questo prezzo il calo esce dalla normale oscillazione.</p></section>
      <section><h2>Notizie</h2>${notizie(d.news, 5)}</section></div>
      <h2>Fatti spiegare da Copilot</h2><p>Copia il testo e incollalo in Copilot: ti spiega cosa è successo e cerca le previsioni dell'azienda.</p><textarea readonly id="cop" aria-label="Testo per Copilot">${h(d.copilot)}</textarea>
      <div class="azioni"><button class="btn pieno" data-az="copia">Copia il testo</button><a class="btn" href="https://copilot.microsoft.com" target="_blank" rel="noopener noreferrer">Apri Copilot</a></div>`;
  },
  crolli: d => `<h1>Quando ${h(d.riga.t)} è crollato, poi cosa è successo?</h1><label>Calo minimo in una settimana: <output id="so">12%</output><input type="range" id="soglia" min="5" max="40" value="12"></label><div id="esito"></div>`,
  backtest: d => `<h1>Seguire le medie su ${h(d.riga.t)} avrebbe funzionato?</h1><p>Compra quando la media veloce supera la lenta, vende quando torna sotto. Storico di 10 anni, 10.000 iniziali, tasse al 26%.</p>
    <div class="camp"><label>Media veloce (settimane)<input id="bv" inputmode="numeric" value="10"></label><label>Media lenta (settimane)<input id="bl" inputmode="numeric" value="30"></label><label>Costo per operazione (%)<input id="bc" inputmode="decimal" value="0,25"></label></div><div id="esito"></div>`,
};

function colori() {
  const i = document.createElement('i'); document.body.append(i);
  const o = Object.fromEntries(['bg', 'ink', 'soft', 'line', 'rosso', 'arancio', 'verde', 'blu'].map(k => { i.style.color = `var(--${k})`; return [k, getComputedStyle(i).color]; }));
  i.remove(); return o;
}
const opzioni = c => ({ autoSize: true, layout: { background: { color: c.bg }, textColor: c.soft, fontFamily: 'Figtree, system-ui, sans-serif', fontSize: 12, panes: { separatorColor: c.line } },
  grid: { vertLines: { visible: false }, horzLines: { color: c.line } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false }, localization: { locale: 'it-IT' }, handleScroll: { vertTouchDrag: false } });
function grafico() {
  const el = $('#grafico'); if (!el) return;
  pulisci();
  const L = window.LightweightCharts, c = colori(), d = T, g = d.gr, on = accese(), ch = L.createChart(el, opzioni(c)); grafici.push(ch);
  const prec = d.riga.c < 10 ? 3 : 2, formato = { type: 'price', precision: prec, minMove: 10 ** -prec }, extra = [];
  const base = { lineWidth: 2, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, priceFormat: formato };
  const punti = a => g.x.map((x, i) => a[i] == null ? { time: iso(x) } : { time: iso(x), value: a[i] });
  const s = ch.addSeries(L.CandlestickSeries, { upColor: c.verde, downColor: c.rosso, wickUpColor: c.verde, wickDownColor: c.rosso, borderVisible: false, priceFormat: formato,
    autoscaleInfoProvider: orig => { const r = orig(); if (!r?.priceRange || !extra.length) return r; return { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, ...extra), maxValue: Math.max(r.priceRange.maxValue, ...extra) } }; } });
  s.setData(g.x.map((x, i) => ({ time: iso(x), open: g.o[i], high: g.h[i], low: g.l[i], close: g.c[i] })));
  const serie = (a, color, o = {}) => ch.addSeries(L.LineSeries, { ...base, color, ...o }).setData(a);
  for (const [k, col] of [['m20', c.blu], ['m50', c.arancio], ['m200', c.soft]]) if (on.has(k)) serie(punti(g[k]), col);
  const orizz = (price, title, color, lineStyle = 2) => { if (price == null) return; extra.push(price); s.createPriceLine({ price, color, lineWidth: 1, lineStyle, axisLabelVisible: true, title }); };
  if (on.has('liv')) { d.res.forEach(([p]) => orizz(p, 'Resistenza', c.rosso)); d.sup.forEach(([p]) => orizz(p, 'Supporto', c.verde)); }
  if (on.has('st')) orizz(d.riga.stop, 'Stop', c.arancio, 1);
  const tg = d.outl?.targets; if (on.has('ob') && tg?.mean) { orizz(tg.high, 'Obiettivo max', c.verde, 1); orizz(tg.mean, 'Obiettivo medio', c.verde, 0); orizz(tg.low, 'Obiettivo min', c.verde, 1); }
  if (on.has('tr') && d.trend) {
    const [a, b, f] = d.trend.x, pass = g.x.filter(x => x >= a && x <= b), fut = [b];
    for (let x = b + 1; x <= f; x++) if (![0, 6].includes(new Date(x * 864e5).getUTCDay())) fut.push(x);
    const retta = (p, q, xs) => xs.map((x, i) => ({ time: iso(x), value: p * (q / p) ** (i / Math.max(1, xs.length - 1)) }));
    for (const k of ['su', 'giu', 'm']) { const [p, q, z] = d.trend[k], m = k === 'm', o = { lineWidth: m ? 2 : 1 }; serie(retta(p, q, pass), c.blu, { ...o, lineStyle: m ? 0 : 1 }); serie(retta(q, z, fut), c.blu, { ...o, lineStyle: m ? 2 : 1 }); }
  }
  ch.addSeries(L.HistogramSeries, { color: c.soft, priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }, 1).setData(punti(g.v));
  const q = ch.addSeries(L.LineSeries, { ...base, color: c.blu, lastValueVisible: true, priceFormat: { type: 'price', precision: 0, minMove: 1 }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 10, maxValue: 90 } }) }, 2);
  q.setData(punti(g.rsi));
  for (const [price, color] of [[70, c.rosso], [30, c.arancio]]) q.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
  [6, 1.2, 1.6].forEach((v, i) => ch.panes()[i]?.setStretchFactor(v));
  ch.timeScale().fitContent();
}
function calcolaCrolli() {
  const s = +$('#soglia').value; $('#so').textContent = s + '%';
  const r = K.crolli(T.st10.x, T.st10.c, T.st10.l, -s / 100), o = r.oriz[2], E = $('#esito');
  if (!r.ev.length) { E.innerHTML = box('grigio', 'Nessun crollo così forte in 10 anni.', 'Prova ad abbassare la soglia.'); return; }
  const dif = (o.pos ?? 0) - o.basePos, v = o.n < 3 ? null : dif > .05 ? ['verde', 'più spesso del normale'] : dif < -.05 ? ['rosso', 'meno spesso del normale'] : ['blu', 'più o meno come al solito'];
  E.innerHTML = `<div class="carte" style="margin-top:14px">${carta('Crolli trovati', r.ev.length, 'in 10 anni al massimo', 'blu')}${carta('Tornati al prezzo di prima', quota(r.recuperati), '', r.recuperati > .7 ? 'verde' : 'arancio')}${carta('Tempo tipico per recuperare', r.giorni == null ? 'n.d.' : nf(r.giorni / 21, 1) + ' mesi', 'solo chi ha recuperato', 'grigio')}${carta('Calo ulteriore tipico', pc(r.extra), 'nelle 12 settimane dopo', 'rosso')}</div>
    ${v ? box(v[0], `Dopo 12 settimane era in guadagno ${v[1]}:`, `${quota(o.pos)} dei casi, contro ${quota(o.basePos)} di un giorno qualsiasi. Nel caso peggiore: ${pc(o.min, 0)}.`) : ''}
    ${r.ev.length < 5 ? box('arancio', 'Pochi casi:', 'le percentuali sono poco affidabili.') : ''}
    <div class="scorri"><table><thead><tr><th>Dopo</th><th>In guadagno</th><th>Giorno qualsiasi</th><th>Risultato tipico</th><th>Giorno qualsiasi</th></tr></thead><tbody>${r.oriz.map(q => `<tr><td>${q.nome}</td><td class="col ${q.pos == null ? 'grigio' : q.pos > q.basePos ? 'verde' : 'rosso'}">${quota(q.pos)}</td><td>${quota(q.basePos)}</td><td class="col ${segno(q.med)}">${pc(q.med)}</td><td>${pc(q.baseMed)}</td></tr>`).join('')}</tbody></table></div>
    <details style="margin-top:14px"><summary>Elenco dei crolli</summary><div class="scorri"><table><thead><tr><th>Data</th><th>Calo</th><th>Dopo 4 sett.</th><th>Dopo 12 sett.</th><th>Giorni per recuperare</th></tr></thead><tbody>${[...r.ev].reverse().map(e => `<tr><td>${data(e.x)}</td><td class="col rosso">${pc(e.calo)}</td><td class="col ${segno(e.dopo[1])}">${pc(e.dopo[1])}</td><td class="col ${segno(e.dopo[2])}">${pc(e.dopo[2])}</td><td>${e.rec ?? 'non ancora'}</td></tr>`).join('')}</tbody></table></div></details>`;
}
function calcolaBt() {
  pulisci();
  const v = Math.round(numero($('#bv').value)), l = Math.round(numero($('#bl').value)), co = numero($('#bc').value), E = $('#esito');
  if (!(v >= 2 && l > v && l <= 100 && co >= 0 && co <= 5)) { E.innerHTML = box('arancio', 'Controlla i numeri:', 'la media veloce deve essere almeno 2 e più corta della lenta (massimo 100), il costo tra 0 e 5%.'); return; }
  const r = K.backtest(T.sett.x, T.sett.o, T.sett.c, v, l, co / 100);
  if (!r) { E.innerHTML = box('arancio', 'Storico troppo corto per queste medie.'); return; }
  const a = r.regola, b = r.tieni, ok = a.fin > b.fin, cel = (x, y, f) => `<td class="col ${x > y ? 'verde' : x < y ? 'rosso' : 'grigio'}">${f(x)}</td>`, n0 = x => nf(x, 0);
  E.innerHTML = box(ok ? 'verde' : 'rosso', ok ? 'La regola ha battuto compra e tieni:' : 'La regola ha perso contro compra e tieni:', `${n0(a.fin)} contro ${n0(b.fin)}.`) + (r.op.length < 30 ? box('arancio', `Solo ${r.op.length} operazioni:`, 'troppo poche per fidarsi del risultato.') : '') +
    `<div id="curva"></div><div class="leg"><span class="blu"><i></i>La regola</span><span class="arancio"><i></i>Compra e tieni</span></div><div class="scorri"><table><thead><tr><th></th><th>La regola</th><th>Compra e tieni</th></tr></thead><tbody>
    <tr><td>Finale, dopo le tasse</td>${cel(a.fin, b.fin, n0)}${cel(b.fin, a.fin, n0)}</tr><tr><td>Rendimento annuo</td>${cel(a.anno, b.anno, pc)}${cel(b.anno, a.anno, pc)}</tr><tr><td>Caduta massima</td>${cel(a.dd, b.dd, pc)}${cel(b.dd, a.dd, pc)}</tr>
    <tr><td>In guadagno</td><td>${quota(a.vinte)}</td><td></td></tr><tr><td>Tempo investito</td><td>${quota(a.dentro)}</td><td>100%</td></tr></tbody></table></div><p class="nota" style="margin-top:10px">Il passato non garantisce il futuro: rivedi la lezione 5.</p>`;
  const L = window.LightweightCharts, c = colori(), ch = L.createChart($('#curva'), opzioni(c)); grafici.push(ch);
  for (const [y, color] of [[r.bh, c.arancio], [r.eq, c.blu]]) ch.addSeries(L.LineSeries, { color, lineWidth: 2, priceLineVisible: false, priceFormat: { type: 'custom', formatter: n0, minMove: 1 } }).setData(r.x.map((x, i) => ({ time: iso(x), value: y[i] })));
  ch.timeScale().fitContent();
}

// ---------------------------------------------------------------- DIARIO
const CHECK = ['Ho scritto il motivo e lo saprei spiegare a un amico', 'So a che prezzo vendo se ho torto, e lo rispetterò', 'Rischio al massimo il 2% del capitale', 'Ho letto le ultime notizie e controllato la trimestrale', 'Ho controllato i segnali di pericolo', "Non compro per paura di perdere l'occasione o per rifarmi di una perdita"];
let OP = [];
const cambio = v => S.sintesi?.cambi?.[v] ?? null, cerca = t => S.sintesi?.righe.find(r => r.t === t);
const esito = (o, px, cx) => ({ eur: (px / cx - o.prezzo_entrata / o.cambio_entrata) * o.quantita, p: px / o.prezzo_entrata - 1 });
const chiusa = o => esito(o, o.prezzo_uscita, o.cambio_uscita || o.cambio_entrata);
function opAperta(o) {
  const px = cerca(o.ticker)?.c, e = px && esito(o, px, cambio(o.valuta) || o.cambio_entrata);
  const al = px && px <= o.stop ? tag('Sotto lo stop: avevi deciso di vendere', 'rosso') : px && o.obiettivo && px >= o.obiettivo ? tag('Obiettivo raggiunto', 'verde') : '';
  return `<details class="op"><summary>${h(o.ticker)} <span class="col ${segno(e?.p)}">${e ? `${pc(e.p)} (${euro(e.eur, 2)})` : 'prezzo in arrivo'}</span> ${al}</summary>
    <p>${h(o.motivo)}</p><p class="nota">Dal ${dataIso(o.data_entrata)}: ${nf(+o.quantita, 4)} azioni a ${pz(+o.prezzo_entrata)} ${h(o.valuta)}. Stop ${pz(+o.stop)}${o.obiettivo ? `, obiettivo ${pz(+o.obiettivo)}` : ''}. Il motivo è ancora valido?</p>
    <form data-chiudi="${o.id}"><div class="camp"><label>Prezzo di uscita (${h(o.valuta)})<input name="px" inputmode="decimal" value="${scrivi(px)}" required></label><label>Perché esco<select name="m"><option>Stop raggiunto</option><option>Obiettivo raggiunto</option><option>Il motivo non era più valido</option><option>Altro</option></select></label></div>
    <label>Cosa ho imparato?<input name="l" maxlength="500"></label><div class="azioni" style="margin-bottom:14px"><button class="btn pieno">Chiudi operazione</button><button type="button" class="btn rosso" data-az="elimina" data-v="${o.id}">Elimina</button></div></form></details>`;
}
function opChiusa(o) {
  const e = chiusa(o);
  return `<details class="op"><summary>${h(o.ticker)} <span class="col ${segno(e.eur)}">${euro(e.eur, 2)} (${pc(e.p)})</span></summary><p class="nota">Dal ${dataIso(o.data_entrata)} al ${dataIso(o.data_uscita)}. ${h(o.motivo_uscita)}.</p><p><b>Perché:</b> ${h(o.motivo)}</p>${o.lezione ? `<p><b>Lezione:</b> ${h(o.lezione)}</p>` : ''}<button class="btn rosso" data-az="elimina" data-v="${o.id}">Elimina</button></details>`;
}
PAG.diario = async () => {
  OP = await D.diario();
  const R = S.sintesi?.righe || [], ap = OP.filter(o => o.stato === 'Aperta'), ch = OP.filter(o => o.stato === 'Chiusa'), t = cerca(S.tk) ? S.tk : R[0]?.t;
  const ris = ch.map(o => chiusa(o).eur), vin = ris.filter(x => x > 0), per = ris.filter(x => x <= 0), tot = ris.reduce((a, b) => a + b, 0);
  return `<h1>Operazioni aperte</h1>${ap.map(opAperta).join('') || '<p class="vuoto">Nessuna operazione aperta.</p>'}
  <h2>Prima di comprare</h2>${R.length ? `<form id="nuova"><div class="due"><div><label>Titolo<select name="t">${R.map(r => r.t).sort().map(x => `<option ${x === t ? 'selected' : ''}>${h(x)}</option>`).join('')}</select></label><div style="height:12px"></div>
    <div class="camp"><label><span data-val>Prezzo di entrata</span><input name="e" inputmode="decimal"></label><label>Stop-loss<input name="s" inputmode="decimal"></label><label>Obiettivo<input name="o" inputmode="decimal"></label></div>
    <div class="camp"><label>Capitale per il trading (€)<input name="c" inputmode="decimal" value="${scrivi(pref('capitale') ?? 5000)}"></label><label>Rischio massimo (%)<input name="r" inputmode="decimal" value="${scrivi(pref('rischio') ?? 1)}"></label></div></div><div id="calcolo"></div></div>
    <div class="camp"><label>Quante azioni compro<input name="q" inputmode="decimal"></label></div>
    <label>Perché compro? (una o due frasi)<textarea name="m" rows="2" maxlength="1000" placeholder="Es. È sceso del 15% per uno scandalo, ma vendite e clienti non cambiano."></textarea></label>
    <div style="margin:10px 0">${CHECK.map((x, i) => `<label class="spunta"><input type="checkbox" name="k${i}">${x}</label>`).join('')}</div>
    <button class="btn pieno" id="registra" disabled>Registra nel diario</button><p class="nota" style="margin-top:8px">Si attiva con prezzi, quantità, motivo e tutta la lista spuntata. L'acquisto vero lo fai tu su Revolut.</p></form>` : senzaDati()}
  <h2>Operazioni chiuse</h2>${ch.length ? `<div class="carte">${carta('Chiuse', ch.length, '', 'blu')}${carta('In guadagno', quota(vin.length / ch.length), '', 'grigio')}${carta('Risultato totale', euro(tot, 2), 'prima di costi e tasse', segno(tot))}${carta('Guadagno medio', vin.length ? euro(K.media(vin), 2) : 'n.d.', '', 'grigio')}${carta('Perdita media', per.length ? euro(K.media(per), 2) : 'n.d.', '', 'grigio')}</div>${ch.map(opChiusa).join('')}` : '<p class="vuoto">Ancora nessuna.</p>'}
  ${OP.length ? '<div class="azioni"><button class="btn" data-az="esporta">Scarica una copia del diario</button></div>' : ''}`;
};
DOPO.diario = () => { if ($('#nuova')) proponi(); };
function proponi() {
  const f = $('#nuova'), r = cerca(f.t.value); if (!r) return;
  f.querySelector('[data-val]').textContent = `Prezzo di entrata (${r.val || 'EUR'})`;
  f.e.value = scrivi(r.c); f.s.value = scrivi(Math.max(0, r.stop)); f.o.value = scrivi(r.c + 2 * (r.c - r.stop)); calcola(true);
}
function calcola(nuovaQ) {
  const f = $('#nuova'), r = cerca(f.t.value), e = numero(f.e.value), s = numero(f.s.value), o = numero(f.o.value), c = numero(f.c.value), ri = numero(f.r.value) / 100, v = r.val || 'EUR', cx = cambio(v);
  if (c > 0) pref('capitale', c); if (ri > 0) pref('rischio', ri * 100);
  const q = cx && s > 0 && s < e && ri > 0 ? K.quantita(c, ri, e, s, cx) : null, rr = o > e && e > s ? Math.round((o - e) / (e - s) * 100) / 100 : 0;
  let H = '';
  if (!cx) H += box('rosso', `Manca il cambio tra euro e ${v}:`, 'non posso calcolare la quantità.');
  else if (!(s > 0 && s < e)) H += box('rosso', 'Lo stop deve essere sotto il prezzo di entrata.');
  if (q) {
    H += `<div class="carte">${carta('Quantità massima', nf(Math.floor(q.q * 100) / 100, 2) + ' azioni', cx !== 1 ? `Cambio: 1 € = ${nf(cx, 3)} ${v}` : '', 'blu')}${carta('Importo', euro(q.importo), quota(q.quota) + ' del capitale', 'grigio')}${carta('Perdita se scatta lo stop', euro(q.perdita), nf(q.perdita / c * 100, 1) + '% del capitale', 'arancio')}${carta('Guadagno / rischio', rr ? nf(rr, 1) + ' : 1' : 'n.d.', rr >= 2 ? 'Buono' : rr >= 1.5 ? 'Accettabile' : 'Basso rispetto al rischio', rr >= 2 ? 'verde' : rr >= 1.5 ? 'blu' : 'rosso')}</div>`;
    if (ri > .02) H += box('arancio', 'Rischi più del 2% del capitale:', 'una serie di perdite fa molto male.');
  }
  if (r.sal === 2) H += box('rosso', `${r.t} ha segnali di pericolo.`, 'Guardali nella scheda Titolo: se il prezzo salta, lo stop può non proteggerti.');
  else if (r.sal === 1) H += box('arancio', `${r.t} ha qualcosa da controllare`, 'nei conti: vedi la scheda Titolo.');
  $('#calcolo').innerHTML = H;
  if (nuovaQ && q) f.q.value = scrivi(Math.floor(q.q * 100) / 100);
  $('#registra').disabled = !(cx && e > 0 && s > 0 && s < e && numero(f.q.value) > 0 && f.m.value.trim() && CHECK.every((_, i) => f['k' + i].checked));
}
function esporta() {
  const col = ['id', 'stato', 'ticker', 'valuta', 'data_entrata', 'prezzo_entrata', 'cambio_entrata', 'quantita', 'stop', 'obiettivo', 'motivo', 'data_uscita', 'prezzo_uscita', 'cambio_uscita', 'motivo_uscita', 'lezione'];
  const q = v => { v = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob(['﻿' + [col.join(';'), ...OP.map(o => col.map(c => q(o[c])).join(';'))].join('\r\n')], { type: 'text/csv' }));
  a.href = u; a.download = `diario-${oggi()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}

// ---------------------------------------------------------------- ALTRO
const LEZIONI = [['Le basi del trading', 'QZ7k6jo8Annnnx4sADC31P'], ['Leggere un grafico', '4agQNaDiJHtmTWFkHnAQ86'], ["Leggere i conti di un'azienda", 'GQvKExSBf9zRuWpYndXAxP'], ['Notizie e trimestrali', 'Q57eijyGR1X3DBRr64ZZzh'], ['Costruire e testare una strategia', 'HNTyWt3zsCv2TYFEcdhb26'], ['La testa del trader', 'WVBh8Gmu7xQhXFG9BouFhw']];
PAG.altro = async () => {
  const w = await D.watchlist();
  return `<h1>Titoli che segui</h1><form id="agg" class="camp" style="grid-template-columns:minmax(0,1fr) auto"><label>Aggiungi un ticker<input name="t" autocapitalize="characters" autocomplete="off" placeholder="Es. ENI.MI" maxlength="15" required></label><button class="btn pieno">Aggiungi</button></form>
  <p class="nota">Formato di Yahoo Finance: nessun suffisso per gli USA, .MI per Milano, .DE per la Germania. I dati arrivano al prossimo aggiornamento.</p>
  ${w.map(t => `<div class="riga" style="align-items:center;padding:6px 0"><span><span class="tk">${h(t)}</span><span class="nm">${h(cerca(t) ? cerca(t).nome || '' : 'in attesa dei dati')}</span></span><button class="btn rosso" data-az="togli" data-v="${h(t)}" aria-label="Togli ${h(t)}">Togli</button></div>`).join('')}
  <h2>Aggiornamento dei dati</h2><p>Parte da solo tre volte al giorno, verso le 6, le 13 e le 22 (un'ora dopo con l'ora legale). Per averlo subito apri GitHub e premi Run workflow, poi torna qui dopo qualche minuto.</p><div class="azioni"><a class="btn" href="${h(link(window.CONFIG.azioni) || '#')}" target="_blank" rel="noopener noreferrer">Apri GitHub</a><button class="btn" data-az="ricarica">Rileggi i dati</button></div>
  <h2>Significato dei colori</h2><div class="tag">${tag('Pericolo o va male', 'rosso')}${tag('Da controllare', 'arancio')}${tag('Va bene', 'verde')}${tag('Succede qualcosa', 'blu')}${tag('Neutro', 'grigio')}</div>
  <h2>Come si usa</h2><p>La guida spiega ogni scheda, i colori e una routine di 20-30 minuti a settimana.</p><div class="azioni"><a class="btn pieno" style="color:#fff" href="https://claude.ai/artifact/Lp3BHH5NuJBqobjuf7kttX" target="_blank" rel="noopener noreferrer">Apri la guida</a></div>
  <h2>Le lezioni</h2><ol>${LEZIONI.map(([n, u]) => `<li style="padding:6px 0"><a href="https://claude.ai/artifact/${u}" target="_blank" rel="noopener noreferrer">${h(n)}</a></li>`).join('')}</ol>
  <div class="azioni" style="margin-top:24px"><button class="btn" data-az="esci">Esci</button></div><p class="nota" style="margin-top:16px">Strumento di analisi e studio, non consulenza finanziaria. I segnali descrivono cosa sta succedendo, non cosa succederà.</p>`;
};

// ---------------------------------------------------------------- eventi
const AZ = {
  ricarica: async () => { ultimo = 0; await mostra(); avviso('Dati riletti.'); },
  filtro: b => { S.filtro = S.filtro === b.dataset.v ? null : b.dataset.v; return mostra(); },
  vista: b => { S.vista = b.dataset.v; return mostra(); },
  linea: b => { const s = accese(), v = b.dataset.v; s.has(v) ? s.delete(v) : s.add(v); pref('linee', [...s]); b.setAttribute('aria-pressed', s.has(v)); grafico(); },
  copia: async () => { const t = $('#cop'); try { await navigator.clipboard.writeText(t.value); avviso('Copiato. Ora incollalo in Copilot.'); } catch { t.select(); avviso('Tieni premuto sul testo e scegli Copia.'); } },
  togli: async b => { await D.togli(b.dataset.v); avviso(`${b.dataset.v} tolto. Sparisce dal Radar al prossimo aggiornamento.`); await mostra(); },
  elimina: async b => {
    if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Tocca ancora per eliminare'; setTimeout(() => { b.dataset.ok = ''; b.textContent = 'Elimina'; }, 4000); return; }
    await D.elimina(+b.dataset.v); avviso('Operazione eliminata.'); await mostra();
  },
  esporta, esci: async () => { await D.esci(); S.sintesi = null; T = null; OP = []; ultimo = 0; accesso(); },
};
const INVIO = {
  async login(f) { try { await D.entra(f.email.value.trim(), f.pw.value); } catch { $('#errore').textContent = 'Non riesco a entrare: controlla email, password e connessione.'; return; } ultimo = 0; await mostra(); },
  async agg(f) { const t = f.t.value.trim().toUpperCase(); if (!/^[A-Z0-9][A-Z0-9.=^-]{0,14}$/.test(t)) return avviso('Questo ticker non è scritto bene.'); await D.aggiungi(t); avviso(`${t} aggiunto.`); await mostra(); },
  async nuova(f) {
    const r = cerca(f.t.value), v = r.val || 'EUR', o = numero(f.o.value);
    await D.registra({ ticker: r.t, valuta: v, cambio_entrata: cambio(v), prezzo_entrata: numero(f.e.value), quantita: numero(f.q.value), stop: numero(f.s.value), obiettivo: o > 0 ? o : null, motivo: f.m.value.trim(), data_entrata: oggi() });
    avviso("Registrata. L'acquisto vero lo fai tu su Revolut."); await mostra(); scrollTo(0, 0);
  },
  async chiudi(f) {
    const o = OP.find(x => x.id === +f.dataset.chiudi), px = numero(f.px.value); if (!(px > 0)) return avviso('Scrivi il prezzo di uscita.');
    await D.modifica(o.id, { stato: 'Chiusa', data_uscita: oggi(), prezzo_uscita: px, cambio_uscita: cambio(o.valuta) || o.cambio_entrata, motivo_uscita: f.m.value, lezione: f.l.value.trim() || null });
    avviso('Operazione chiusa.'); await mostra();
  },
};
document.addEventListener('click', async e => { const b = e.target.closest('[data-az]'); if (!b) return; try { await AZ[b.dataset.az](b); } catch (x) { avviso('Non riuscito: ' + x.message); } });
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, btn = f.querySelector('button:not([type=button])'); btn.disabled = true;
  try { await INVIO[f.dataset.chiudi ? 'chiudi' : f.id](f); } catch (x) { avviso('Non riuscito: ' + x.message); } finally { btn.disabled = false; }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'soglia') calcolaCrolli(); else if (['bv', 'bl', 'bc'].includes(t.id)) calcolaBt();
  else if (t.form?.id === 'nuova' && t.name !== 't') calcola(['e', 's', 'c', 'r'].includes(t.name));
});
document.addEventListener('change', e => { const t = e.target; if (t.id === 'scegli') location.hash = vai(t.value); else if (t.form?.id === 'nuova' && t.name === 't') proponi(); });
addEventListener('hashchange', async () => { if (D && await D.entrato()) { scrollTo(0, 0); mostra(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.sintesi && Date.now() - ultimo > 18e5 && !location.hash.startsWith('#diario')) mostra(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (location.hash.startsWith('#titolo')) mostra(); });

(async () => {
  if (!D) { pagina.innerHTML = box('blu', 'App in preparazione.', 'Manca il collegamento a Supabase.'); return; }
  try { (await D.entrato()) ? await mostra() : accesso(); } catch (e) { console.error(e); accesso(); }
})();
})();
