"""Prova: Yahoo risponde anche dai server di GitHub?

Usa le stesse funzioni del Radar di Mercato e aggiunge una riga a risultati.md.
I titoli sono un elenco di esempio, non una watchlist personale.
"""
from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import yfinance as yf

from radar.data import load_prices
from radar.forecast import outlook
from radar.journal import next_earnings
from radar.news import ticker_news, world_news
from radar.risk import fundamentals

STOCKS = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "AMD", "ASML", "TSM", "PLTR", "NFLX", "JPM",
          "XOM", "LLY", "NVO", "KO", "COIN", "ENI.MI", "ISP.MI", "UCG.MI", "STLAM.MI", "RACE.MI", "LDO.MI"]
ALL = [*STOCKS, "SPY", "QQQ", "GLD"]  # gli ETF non hanno bilanci né trimestrali
OUT = Path(__file__).with_name("risultati.md")
HEAD = ("# Risultati prova Yahoo\n\n"
        "Dati arrivati / richiesti. Esito OK: prezzi almeno 95%, bilanci e stime almeno 80%.\n\n"
        "| Quando (Italia) | Tentativo | Esito | Prezzi | Bilanci | Stime | Trimestrali | Notizie titoli "
        "| Notizie mondo | Secondi | Errore |\n|---|---|---|---|---|---|---|---|---|---|---|\n")
RETRY_WAIT = 300


def probe() -> str:
    """Una richiesta diretta, per leggere l'errore esatto (le altre funzioni lo nascondono)."""
    try:
        return "nessuno" if (yf.Ticker("AAPL").info or {}).get("marketCap") else "risposta vuota"
    except Exception as e:
        return f"{type(e).__name__}: {str(e)[:100]}".replace("|", "/").replace("\n", " ")


def count(fn, names, good) -> tuple[int, int]:
    def one(t):
        try:
            return bool(good(fn(t)))
        except Exception:
            return False
    with ThreadPoolExecutor(max_workers=4) as ex:
        return sum(ex.map(one, names)), len(names)


def safe(fn, total: int) -> tuple[int, int]:
    try:
        return min(fn(), total), total
    except Exception as e:
        print("Errore:", type(e).__name__, e)
        return 0, total


def attempt(n: int) -> bool:
    t0 = time.time()
    res = [
        safe(lambda: len(load_prices(ALL)), len(ALL)),
        count(fundamentals, STOCKS, lambda f: f.get("marketCap") and f.get("revenue")),
        count(outlook, STOCKS, lambda o: o.get("targets") or o.get("eps")),
        count(next_earnings, STOCKS, bool),
        count(ticker_news, ALL, bool),
        safe(lambda: len(world_news()), 20),
    ]
    share = [a / b for a, b in res]
    ok = share[0] >= 0.95 and share[1] >= 0.8 and share[2] >= 0.8
    verdict = "✅ OK" if ok else "🟠 parziale" if share[0] >= 0.95 else "❌ bloccato"
    when = datetime.now(ZoneInfo("Europe/Rome")).strftime("%d/%m/%Y %H:%M")
    row = [when, str(n), verdict, *(f"{a}/{b}" for a, b in res), f"{time.time() - t0:.0f}", probe()]
    if not OUT.exists():
        OUT.write_text(HEAD, encoding="utf-8")
    with OUT.open("a", encoding="utf-8") as f:
        f.write("| " + " | ".join(row) + " |\n")
    print(" | ".join(row))
    return ok


if __name__ == "__main__":
    if not attempt(1):
        time.sleep(RETRY_WAIT)  # se è un blocco breve, il secondo tentativo lo mostra
        attempt(2)
