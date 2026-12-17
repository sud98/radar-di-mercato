"""Linee automatiche per il grafico e previsioni degli analisti.

Niente qui prevede il futuro: la tendenza è il prolungamento del passato recente,
gli obiettivi sono opinioni degli analisti (che spesso sbagliano).
"""
from __future__ import annotations

import math

import numpy as np
import pandas as pd
import yfinance as yf


# ------------------------------------------------------------ tendenza (canale di regressione)
def trend_channel(close: pd.Series, days: int = 126, ahead: int = 21) -> dict | None:
    """Retta di tendenza sugli ultimi `days` giorni di borsa (scala logaritmica), con banda ±2 deviazioni.

    Restituisce le serie storiche e la proiezione per `ahead` giorni di borsa.
    """
    c = close.dropna().iloc[-days:]
    if len(c) < 40:
        return None
    y = np.log(c.values)
    x = np.arange(len(y))
    slope, icpt = np.polyfit(x, y, 1)
    resid = y - (slope * x + icpt)
    sd = float(resid.std())
    r2 = 1 - float((resid ** 2).sum()) / float(((y - y.mean()) ** 2).sum() or 1)
    fut_x = np.arange(len(y), len(y) + ahead)
    fut_idx = pd.bdate_range(c.index[-1] + pd.Timedelta(days=1), periods=ahead, tz=c.index.tz)
    fit = pd.Series(np.exp(slope * x + icpt), index=c.index)
    proj = pd.Series(np.exp(slope * fut_x + icpt), index=fut_idx)
    return {
        "fit": fit, "up": fit * math.exp(2 * sd), "dn": fit * math.exp(-2 * sd),
        "proj": proj, "proj_up": proj * math.exp(2 * sd), "proj_dn": proj * math.exp(-2 * sd),
        "annual": math.exp(slope * 252) - 1,  # ritmo annuo della tendenza
        "r2": r2,  # 0..1: quanto il prezzo ha seguito davvero la retta
        "pos": float(resid[-1] / sd) if sd else 0.0,  # dove sta il prezzo nel canale (-2 basso, +2 alto)
        "days": days,
    }


# ------------------------------------------------------------ supporti e resistenze
def levels(df: pd.DataFrame, window: int = 10, lookback: int = 260, max_each: int = 2,
           max_dist: float = 0.15) -> dict:
    """Livelli dove il prezzo si è girato più volte: massimi e minimi locali raggruppati.

    resistenze = sopra il prezzo attuale, supporti = sotto.
    """
    d = df.iloc[-lookback:]
    hi, lo, close = d["High"], d["Low"], float(d["Close"].iloc[-1])
    piv = []
    for i in range(window, len(d) - window):
        if hi.iloc[i] == hi.iloc[i - window:i + window + 1].max():
            piv.append(float(hi.iloc[i]))
        if lo.iloc[i] == lo.iloc[i - window:i + window + 1].min():
            piv.append(float(lo.iloc[i]))
    piv += [float(hi.max()), float(lo.min())]
    piv.sort()
    tol = 0.03  # prezzi entro il 3% contano come lo stesso livello
    groups: list[list[float]] = []
    for p in piv:
        if groups and p <= groups[-1][0] * (1 + tol):
            groups[-1].append(p)
        else:
            groups.append([p])
    lv = [(float(np.mean(g)), len(g)) for g in groups]
    near = [l for l in lv if abs(l[0] / close - 1) <= max_dist]  # solo livelli entro il 15% dal prezzo
    res = sorted([l for l in near if l[0] > close * 1.005], key=lambda l: l[0])[:max_each]
    sup = sorted([l for l in near if l[0] < close * 0.995], key=lambda l: -l[0])[:max_each]
    return {"resistances": res, "supports": sup, "hi52": float(hi.max()), "lo52": float(lo.min())}


# ------------------------------------------------------------ previsioni degli analisti
def _row(df, period):
    try:
        if df is None or df.empty or period not in df.index:
            return None
        r = df.loc[period]
        return {k: (None if pd.isna(v) else v) for k, v in r.items()}
    except Exception:
        return None


def outlook(ticker: str) -> dict:
    """Obiettivi di prezzo, giudizi e stime di utili e ricavi degli analisti (fonte Yahoo Finance)."""
    out: dict = {"ok": False}
    try:
        t = yf.Ticker(ticker)
    except Exception:
        return out
    try:
        pt = t.analyst_price_targets or {}
        if pt.get("mean"):
            out["targets"] = {k: float(v) for k, v in pt.items() if v is not None}
            out["ok"] = True
    except Exception:
        pass
    try:
        rs = t.recommendations_summary
        if rs is not None and not rs.empty:
            r0 = rs.iloc[0]
            out["recs"] = {k: int(r0.get(k, 0) or 0) for k in ("strongBuy", "buy", "hold", "sell", "strongSell")}
            out["ok"] = True
    except Exception:
        pass
    for name, attr in (("eps", "earnings_estimate"), ("rev", "revenue_estimate")):
        try:
            df = getattr(t, attr)
            rows = {p: _row(df, p) for p in ("0y", "+1y")}
            if any(rows.values()):
                out[name] = rows
                out["ok"] = True
        except Exception:
            pass
    return out


def consensus(recs: dict | None) -> tuple[str, str, int]:
    """Giudizio medio degli analisti: (testo, tono, numero analisti)."""
    if not recs:
        return "n.d.", "grey", 0
    n = sum(recs.values())
    if not n:
        return "n.d.", "grey", 0
    score = (2 * recs["strongBuy"] + recs["buy"] - recs["sell"] - 2 * recs["strongSell"]) / n
    if score >= 1.0:
        return "Comprare", "green", n
    if score >= 0.4:
        return "Più comprare che tenere", "green", n
    if score > -0.4:
        return "Tenere", "grey", n
    return "Vendere", "red", n
