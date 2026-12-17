"""Regole che trasformano prezzi + notizie in motivazioni leggibili.

Non sono previsioni: indicano solo che "sta succedendo qualcosa" su un titolo.
Ogni regola aggiunge un punteggio (+ rialzista, - ribassista) e una motivazione.
Le regole "notevoli" alzano il livello di attenzione (ordinamento del radar).
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

import pandas as pd

from .indicators import add_indicators


def _f(x) -> float:
    try:
        v = float(x)
        return v if math.isfinite(v) else float("nan")
    except (TypeError, ValueError):
        return float("nan")


def analyze(ticker: str, df: pd.DataFrame, news: list[dict] | None = None) -> dict:
    d = add_indicators(df)
    close = _f(d["Close"].iloc[-1])

    def ret(n: int) -> float:
        return close / _f(d["Close"].iloc[-1 - n]) - 1 if len(d) > n else float("nan")

    r1w, r4w = ret(5), ret(20)
    sma50, sma200 = _f(d["SMA50"].iloc[-1]), _f(d["SMA200"].iloc[-1])
    rsi_v = _f(d["RSI"].iloc[-1])
    atr_v = _f(d["ATR"].iloc[-1])

    reasons: list[tuple[int, str, bool]] = []  # (punti, testo, notevole)

    # --- Trend di fondo ---
    if not math.isnan(sma200):
        if close > sma50 > sma200:
            reasons.append((1, "Trend rialzista: prezzo sopra le medie a 50 e 200 giorni.", False))
        elif close < sma50 < sma200:
            reasons.append((-1, "Trend ribassista: prezzo sotto le medie a 50 e 200 giorni.", False))

        diff = d["SMA50"] - d["SMA200"]
        if len(diff.dropna()) > 11:
            before, now = _f(diff.iloc[-11]), _f(diff.iloc[-1])
            if before < 0 < now:
                reasons.append((2, "Golden cross nelle ultime 2 settimane: la media a 50 gg ha superato quella a 200 gg.", True))
            elif before > 0 > now:
                reasons.append((-2, "Death cross nelle ultime 2 settimane: la media a 50 gg è scesa sotto quella a 200 gg.", True))

    # --- Rottura della media a 50 giorni nell'ultima settimana ---
    if len(d) > 56 and not math.isnan(sma50):
        before = _f(d["Close"].iloc[-6]) - _f(d["SMA50"].iloc[-6])
        now = close - sma50
        if before < 0 < now:
            reasons.append((1, "Questa settimana il prezzo è tornato sopra la media a 50 giorni.", True))
        elif before > 0 > now:
            reasons.append((-1, "Questa settimana il prezzo è sceso sotto la media a 50 giorni.", True))

    # --- RSI ---
    if not math.isnan(rsi_v):
        if rsi_v < 30:
            reasons.append((1, f"RSI {rsi_v:.0f}: ipervenduto, possibile rimbalzo (ma la tendenza resta debole).", True))
        elif rsi_v > 70:
            reasons.append((-1, f"RSI {rsi_v:.0f}: ipercomprato, rischio di ritracciamento dopo la corsa.", True))

    # --- Movimento anomalo della settimana ---
    daily_ret = d["Close"].pct_change().iloc[-260:]
    weekly_vol = _f(daily_ret.std()) * math.sqrt(5)
    if weekly_vol > 0 and not math.isnan(r1w) and abs(r1w) > 2 * weekly_vol:
        sign = 1 if r1w > 0 else -1
        reasons.append((sign, f"Movimento settimanale anomalo: {r1w:+.1%}, circa {abs(r1w) / weekly_vol:.1f} volte "
                              f"l'oscillazione normale.", True))

    # --- Volumi ---
    vol_ratio = float("nan")
    if len(d) > 56:
        base = _f(d["VolAvg50"].iloc[-6])
        if base > 0:
            vol_ratio = _f(d["Volume"].iloc[-5:].mean()) / base
            if vol_ratio > 1.8:
                sign = 1 if r1w > 0 else -1
                reasons.append((sign, f"Volumi {vol_ratio:.1f}x la media: c'è molto interesse sul titolo.", True))

    # --- Massimi / minimi a 52 settimane ---
    hi52 = _f(d["High"].iloc[-252:].max())
    lo52 = _f(d["Low"].iloc[-252:].min())
    if len(d) >= 200:
        if _f(d["High"].iloc[-5:].max()) >= hi52 * 0.999:
            reasons.append((1, "Nuovo massimo a 52 settimane questa settimana (breakout).", True))
        elif close <= lo52 * 1.03:
            reasons.append((-1, "Prezzo vicino al minimo a 52 settimane.", True))

    # --- Notizie ---
    news = news or []
    cutoff = datetime.now(timezone.utc) - timedelta(days=7)
    recent = [n for n in news if n.get("date") and n["date"] >= cutoff]
    news_sent = sum(n["sentiment"] for n in recent) / len(recent) if recent else float("nan")
    if len(recent) >= 2 and news_sent > 0.25:
        reasons.append((1, f"Notizie della settimana prevalentemente positive ({len(recent)} articoli).", True))
    elif len(recent) >= 2 and news_sent < -0.25:
        reasons.append((-1, f"Notizie della settimana prevalentemente negative ({len(recent)} articoli).", True))
    elif len(recent) >= 8:
        reasons.append((0, f"Molte notizie questa settimana ({len(recent)}): il titolo è al centro dell'attenzione.", True))

    score = sum(r[0] for r in reasons)
    attention = sum(1 for r in reasons if r[2])
    if score >= 3:
        status = "🟢 Forza"
    elif score <= -3:
        status = "🔴 Debolezza"
    elif score > 0:
        status = "🟡 Lieve forza"
    elif score < 0:
        status = "🟠 Lieve debolezza"
    else:
        status = "⚪ Neutro"

    return {
        "ticker": ticker,
        "close": close,
        "r1w": r1w,
        "r4w": r4w,
        "rsi": rsi_v,
        "vol_ratio": vol_ratio,
        "dist_hi52": close / hi52 - 1 if hi52 else float("nan"),
        "risk_level": close - 2 * atr_v if not math.isnan(atr_v) else float("nan"),
        "news_count": len(recent),
        "news_sentiment": news_sent,
        "score": score,
        "attention": attention,
        "status": status,
        "reasons": reasons,
    }
