// Accesso ai dati. Su localhost senza configurazione usa i file di docs/demo (solo per le prove).
(() => {
'use strict';
const C = window.CONFIG, NOME = 'radar-dati';
const locale = ['localhost', '127.0.0.1'].includes(location.hostname) && !C.url;

function controlla({ data, error }) { if (error) throw new Error(error.message); return data; }

function online() {
  const db = supabase.createClient(C.url, C.chiave);
  let versioni = null;
  return {
    entrato: async () => !!(await db.auth.getSession()).data.session,
    entra: async (email, password) => controlla(await db.auth.signInWithPassword({ email, password })),
    esci: async () => { await caches.delete(NOME).catch(() => {}); await db.auth.signOut({ scope: 'local' }); },
    async versioni() { versioni = Object.fromEntries(controlla(await db.from('dati').select('chiave,aggiornato')).map(r => [r.chiave, r.aggiornato])); return versioni; },
    // Si scarica una voce solo se è cambiata: il resto viene dalla memoria del telefono.
    async leggi(chiave) {
      const v = versioni?.[chiave]; if (!v) return null;
      const url = `./_dati/${encodeURIComponent(chiave)}`, mem = window.caches ? await caches.open(NOME).catch(() => null) : null;
      const salvato = mem && await mem.match(url);
      if (salvato?.headers.get('x-v') === v) return salvato.json();
      const r = controlla(await db.from('dati').select('contenuto').eq('chiave', chiave).maybeSingle());
      if (!r) return null;
      await mem?.put(url, new Response(JSON.stringify(r.contenuto), { headers: { 'x-v': v } })).catch(() => {});
      return r.contenuto;
    },
    watchlist: async () => controlla(await db.from('watchlist').select('ticker').order('aggiunto').order('ticker')).map(r => r.ticker),
    aggiungi: async t => controlla(await db.from('watchlist').upsert({ ticker: t }, { ignoreDuplicates: true, onConflict: 'user_id,ticker' })),
    togli: async t => controlla(await db.from('watchlist').delete().eq('ticker', t)),
    diario: async () => controlla(await db.from('diario').select('*').order('id', { ascending: false })),
    registra: async r => controlla(await db.from('diario').insert(r)),
    modifica: async (id, r) => controlla(await db.from('diario').update(r).eq('id', id)),
    elimina: async id => controlla(await db.from('diario').delete().eq('id', id)),
  };
}

function prova() {
  const L = (k, d) => JSON.parse(localStorage.getItem('demo-' + k) || JSON.stringify(d)), S = (k, v) => localStorage.setItem('demo-' + k, JSON.stringify(v));
  const j = async k => { const r = await fetch(`demo/${encodeURIComponent(k)}.json`); return r.ok ? r.json() : null; };
  const wl = async () => L('wl', null) || (await j('sintesi')).contenuto.righe.map(r => r.t);
  return {
    entrato: async () => true, entra: async () => {}, esci: async () => {},
    versioni: async () => ({ sintesi: (await j('sintesi')).aggiornato }), leggi: async k => (await j(k))?.contenuto ?? null,
    watchlist: wl, aggiungi: async t => S('wl', [...new Set([...await wl(), t])]), togli: async t => S('wl', (await wl()).filter(x => x !== t)),
    diario: async () => L('di', []), registra: async r => S('di', [{ id: Date.now(), stato: 'Aperta', data_entrata: new Date().toISOString().slice(0, 10), ...r }, ...L('di', [])]),
    modifica: async (id, r) => S('di', L('di', []).map(x => x.id === id ? { ...x, ...r } : x)), elimina: async id => S('di', L('di', []).filter(x => x.id !== id)),
  };
}
window.Dati = locale ? prova() : C.url ? online() : null;
})();
