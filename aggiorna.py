"""Scarica i dati, fa i calcoli e li salva su Supabase. Lo esegue GitHub Actions a orari fissi.

  python aggiorna.py           usa Supabase (serve la variabile SUPABASE_SECRET_KEY)
  python aggiorna.py --locale  scrive i file in docs/demo, per provare la pagina sul PC
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import requests

from radar.ai import build_prompt
from radar.data import load_prices, to_weekly
from radar.forecast import consensus, levels, outlook, trend_channel
from radar.indicators import add_indicators
from radar.journal import next_earnings
from radar.news import ticker_news, world_news
from radar.risk import assess, fundamentals
from radar.signals import analyze
from radar.themes import match_themes

# I registri di GitHub Actions sono pubblici: yfinance ci scriverebbe i titoli che segui
logging.getLogger("yfinance").setLevel(logging.CRITICAL + 1)

HERE = Path(__file__).parent
DEMO = HERE / "docs" / "demo"
DEFAULT = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "AMD", "ASML", "TSM", "PLTR", "NFLX", "JPM",
           "XOM", "LLY", "NVO", "KO", "COIN", "ENI.MI", "ISP.MI", "UCG.MI", "STLAM.MI", "RACE.MI", "LDO.MI",
           "SPY", "QQQ", "GLD"]
MIN_SHARE = 0.6     # sotto questa quota di prezzi arrivati, Yahoo ci sta bloccando: non si salva niente
RETRY_WAIT = 300
TICKER_OK = re.compile(r"^[A-Z0-9][A-Z0-9.\-=^]{0,14}$")


# ------------------------------------------------------------ dove si salvano i dati
class Supabase:
    def __init__(self) -> None:
        cfg = (HERE / "docs" / "config.js").read_text(encoding="utf-8")
        m = re.search(r"https://[a-z0-9]+\.supabase\.co", cfg)
        key = os.environ.get("SUPABASE_SECRET_KEY", "").strip()
        if not m or not key:
            sys.exit("Manca l'indirizzo di Supabase in docs/config.js o il secret SUPABASE_SECRET_KEY.")
        self.url = m.group(0) + "/rest/v1/"
        self.s = requests.Session()
        self.s.headers["apikey"] = key
        if not key.startswith("sb_"):  # le chiavi vecchie (JWT) vogliono anche questa intestazione
            self.s.headers["Authorization"] = f"Bearer {key}"

    def _call(self, method: str, path: str, **kw):
        r = self.s.request(method, self.url + path, timeout=60, **kw)
        if not r.ok:
            sys.exit(f"Supabase ha risposto {r.status_code} su {path.split('?')[0]}: {r.text[:200]}")
        return r.json() if r.text else None

    def tickers(self) -> list[str]:
        rows = self._call("GET", "watchlist?select=ticker&order=aggiunto,ticker")
        rows += self._call("GET", "diario?select=ticker&stato=eq.Aperta")
        return [r["ticker"] for r in rows]

    def previous(self) -> dict[str, dict]:
        rows = self._call("GET", "dati?chiave=neq.mondo&select=chiave,riga:contenuto->riga,fund:contenuto->fund,"
                                 "outl:contenuto->outl,trim:contenuto->trim")
        return {r["chiave"]: r for r in rows}

    def save(self, rows: list[dict]) -> None:
        for r in rows:
            self._call("POST", "dati?on_conflict=chiave", data=json.dumps(r, ensure_ascii=False).encode(),
                       headers={"Content-Type": "application/json", "Prefer": "resolution=merge-duplicates"})

    def prune(self, keep: list[str]) -> None:
        rows = self._call("GET", "dati?select=chiave")
        for k in [r["chiave"] for r in rows if r["chiave"] not in (*keep, "sintesi")]:
            self._call("DELETE", "dati", params={"chiave": f"eq.{k}"})


class Local:
    def tickers(self):
        return DEFAULT

    def previous(self):
        return {}

    def save(self, rows):
        DEMO.mkdir(parents=True, exist_ok=True)
        for r in rows:
            (DEMO / f"{r['chiave']}.json").write_text(json.dumps(r, ensure_ascii=False), encoding="utf-8")

    def prune(self, keep):
        pass


# ------------------------------------------------------------ conversioni
def clean(x):
    """Rende i dati scrivibili in JSON: niente NaN, numeri a 6 cifre significative."""
    if isinstance(x, dict):
        return {str(k): clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, pd.Series, np.ndarray)):
        return [clean(v) for v in x]
    if isinstance(x, datetime):
        return x.isoformat()
    if isinstance(x, (bool, np.bool_)):
        return bool(x)
    if isinstance(x, (int, np.integer)):
        return int(x)
    if isinstance(x, (float, np.floating)):
        v = float(x)
        return float(f"{v:.6g}") if math.isfinite(v) else None
    return x


def days(idx) -> list[int]:
    """Date come giorni dal 1970, per occupare poco spazio."""
    return [int(d) for d in (pd.DatetimeIndex(idx).normalize() - pd.Timestamp("1970-01-01")).days]


def news_list(items: list[dict], n: int) -> list[dict]:
    return [{"t": i["title"], "u": i["url"], "f": i["source"], "d": i["date"], "s": i["sentiment"]}
            for i in (items or [])[:n]]


def pmap(fn, names: list[str]) -> dict:
    with ThreadPoolExecutor(max_workers=4) as ex:
        return dict(zip(names, ex.map(fn, names)))


# ------------------------------------------------------------ calcoli per un titolo
def copilot_text(t: str, r: dict, rk: dict, out: dict, tc, lv: dict, trim, weekly, news) -> str:
    f = [f"Prezzo attuale: {r['close']:.2f}",
         f"Variazione 1 settimana: {r['r1w']:+.1%}; 4 settimane: {r['r4w']:+.1%}",
         f"RSI(14): {r['rsi']:.0f}; distanza dal massimo a 52 settimane: {r['dist_hi52']:+.1%}",
         f"Prossima trimestrale: {trim or 'non disponibile'}",
         "Segnali tecnici: " + ("; ".join(x[1] for x in r["reasons"]) or "nessuno"),
         "Segnali di pericolo (bilancio e scambi): " + ("; ".join(x[1] for x in rk["flags"]) or "nessuno")]
    tg = out.get("targets") or {}
    if tg.get("mean"):
        f.append(f"Obiettivo medio analisti a 12 mesi: {tg['mean']:.2f} ({tg['mean'] / r['close'] - 1:+.0%})")
    giud, _, n = consensus(out.get("recs"))
    if n:
        f.append(f"Giudizio analisti: {giud} ({n} analisti)")
    for per, lab in (("0y", "quest'anno"), ("+1y", "l'anno prossimo")):
        e = (out.get("eps") or {}).get(per) or {}
        if e.get("avg") is not None:
            g = e.get("growth")
            f.append(f"Utile per azione atteso {lab}: {e['avg']:.2f}" + (f" ({g:+.0%})" if g is not None else ""))
    rv = (out.get("rev") or {}).get("0y") or {}
    if rv.get("avg"):
        f.append(f"Ricavi attesi quest'anno: {rv['avg'] / 1e9:.1f} miliardi")
    if tc:
        f.append(f"Tendenza ultimi 6 mesi: ritmo {tc['annual']:+.0%} annuo")
    f.append("Supporti: " + (", ".join(f"{p:.2f}" for p, _ in lv["supports"]) or "nessuno vicino")
             + "; resistenze: " + (", ".join(f"{p:.2f}" for p, _ in lv["resistances"]) or "nessuna vicina"))
    f.append("Chiusure settimanali ultime 12 settimane: "
             + ", ".join(f"{d:%d/%m} {v:.2f}" for d, v in weekly["Close"].iloc[-12:].items()))
    return build_prompt(t, "\n".join(f), news)


def build(t: str, df10: pd.DataFrame, fund: dict, out: dict, trim, news: list[dict]) -> dict:
    df = df10[df10.index >= df10.index[-1] - pd.DateOffset(years=2)]
    r = analyze(t, df, news)
    rk = assess(fund, df, news)
    d = add_indicators(df).iloc[-260:]
    tc, lv, w = trend_channel(df["Close"]), levels(df), to_weekly(df10)
    giud, tono, n_an = consensus(out.get("recs"))
    riga = {
        "t": t, "nome": fund.get("shortName"), "val": fund.get("currency"), "g": days(df.index[-1:])[0],
        "c": r["close"], "r1": r["r1w"], "r4": r["r4w"], "rsi": r["rsi"], "vol": r["vol_ratio"], "max": r["dist_hi52"],
        "nn": r["news_count"], "sent": r["news_sentiment"], "p": r["score"], "att": r["attention"], "st": r["status"],
        "sal": rk["severity"], "stop": r["risk_level"],
    }
    trend = None
    if tc:
        x = days(tc["fit"].index[[0, -1]]) + days(tc["proj"].index[-1:])
        ends = lambda a, b: [a.iloc[0], a.iloc[-1], b.iloc[-1]]  # in scala logaritmica è una retta: bastano gli estremi
        trend = {"x": x, "m": ends(tc["fit"], tc["proj"]), "su": ends(tc["up"], tc["proj_up"]),
                 "giu": ends(tc["dn"], tc["proj_dn"]), "anno": tc["annual"], "r2": tc["r2"], "pos": tc["pos"]}
    return {
        "riga": riga, "fund": fund, "outl": out, "trim": trim,
        "motivi": [[p, txt] for p, txt, _ in r["reasons"]],
        "rischi": rk["flags"], "bil_ok": rk["data_ok"], "giud": [giud, tono, n_an],
        "trend": trend, "res": lv["resistances"], "sup": lv["supports"],
        "gr": {"x": days(d.index), "o": d["Open"], "h": d["High"], "l": d["Low"], "c": d["Close"], "v": d["Volume"],
               "m20": d["SMA20"], "m50": d["SMA50"], "m200": d["SMA200"], "rsi": d["RSI"]},
        "st10": {"x": days(df10.index), "c": df10["Close"], "l": df10["Low"]},
        "sett": {"x": days(w.index), "o": w["Open"], "c": w["Close"]},
        "news": news_list(news, 10),
        "copilot": copilot_text(t, r, rk, out, tc, lv, trim, w, news),
    }


def fund_with_name(t: str) -> dict:
    import yfinance as yf
    f = fundamentals(t)
    try:
        f["shortName"] = (yf.Ticker(t).info or {}).get("shortName")
    except Exception:
        pass
    return f


# ------------------------------------------------------------ programma
def main() -> None:
    db = Local() if "--locale" in sys.argv else Supabase()
    wanted = list(dict.fromkeys(x.strip().upper() for x in db.tickers()))
    names = [x for x in wanted if TICKER_OK.match(x)][:80]
    if not names:
        print("Watchlist vuota: niente da fare.")
        return
    prices = load_prices(names, period="10y")
    if len(prices) < MIN_SHARE * len(names):
        print(f"Arrivati solo {len(prices)} prezzi su {len(names)}: riprovo fra {RETRY_WAIT // 60} minuti.")
        time.sleep(RETRY_WAIT)
        prices = load_prices(names, period="10y")
    if len(prices) < MIN_SHARE * len(names):
        sys.exit(f"Yahoo non risponde ({len(prices)} su {len(names)}): lascio i dati precedenti.")

    prev, got = db.previous(), list(prices)
    funds, outs, trims, news = (pmap(f, got) for f in (fund_with_name, outlook, next_earnings, ticker_news))
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    rows, table, kept = [], [], 0
    for t in names:
        old = prev.get(t) or {}
        if t not in prices:
            if old.get("riga"):  # prezzo mancante: resta la riga di prima, la pagina ne mostra la data
                table.append(old["riga"])
            continue
        fund, out, trim = funds[t], outs[t], trims[t]
        if not fund.get("quoteType") and old.get("fund"):
            fund, kept = old["fund"], kept + 1
        if not out.get("ok") and old.get("outl"):
            out = old["outl"]
        data = clean(build(t, prices[t], fund, out, trim or old.get("trim"), news[t]))
        rows.append({"chiave": t, "aggiornato": now, "contenuto": data})
        table.append(data["riga"])

    wn = world_news()
    themes = match_themes(wn)
    extra = sorted({t for th in themes for t in th["tickers"]} - set(prices))
    tp = {**prices, **(load_prices(extra, period="3mo") if extra else {})}

    def quote(t):
        df = tp.get(t)
        if df is None or len(df) < 6:
            return {"t": t}
        return {"t": t, "c": df["Close"].iloc[-1], "r1": df["Close"].iloc[-1] / df["Close"].iloc[-6] - 1}

    curs = sorted({(r.get("val") or "EUR") for r in table} - {"EUR"})
    fx = load_prices([f"EUR{c}=X" for c in curs if c.isalpha() and c.isupper()], period="3mo")
    rates = {"EUR": 1.0, **{k[3:6]: df["Close"].iloc[-1] for k, df in fx.items()}}
    order = sorted(table, key=lambda r: (r["att"], abs(r["p"])), reverse=True)
    mondo = {"temi": [{"nome": th["theme"], "perche": th["why"], "n": th["count"], "s": th["avg_sentiment"],
                       "titoli": [quote(t) for t in th["tickers"]], "news": news_list(th["news"], 6)} for th in themes],
             "news": news_list(wn, 40)}
    if wn:
        rows.append({"chiave": "mondo", "aggiornato": now, "contenuto": clean(mondo)})
    sintesi = {"righe": order, "mancanti": [t for t in wanted if t not in {r["t"] for r in table}], "cambi": rates}
    rows.append({"chiave": "sintesi", "aggiornato": now, "contenuto": clean(sintesi)})  # per ultima: segna "tutto fatto"
    db.save(rows)
    db.prune([*names, "mondo"])
    kb = sum(len(json.dumps(r)) for r in rows) / 1024
    print(f"Aggiornati {len(prices)} titoli su {len(names)}, {len(wn)} notizie, bilanci riusati {kept}, {kb:.0f} KB.")


if __name__ == "__main__":
    main()
