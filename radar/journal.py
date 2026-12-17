"""Diario delle operazioni, salvato in diario.csv accanto all'app (resta sul tuo computer)."""
from __future__ import annotations

from datetime import date
from pathlib import Path

import pandas as pd
import yfinance as yf

JOURNAL_FILE = Path(__file__).resolve().parent.parent / "diario.csv"

COLUMNS = [
    "id", "Stato", "Ticker", "Data entrata", "Prezzo entrata", "Quantità", "Stop", "Obiettivo",
    "Motivo", "Data uscita", "Prezzo uscita", "Motivo uscita", "Risultato €", "Risultato %", "Lezione",
]


def load() -> pd.DataFrame:
    if JOURNAL_FILE.exists():
        df = pd.read_csv(JOURNAL_FILE, encoding="utf-8")
        for c in COLUMNS:
            if c not in df.columns:
                df[c] = None
        return df[COLUMNS]
    return pd.DataFrame(columns=COLUMNS)


def _save(df: pd.DataFrame) -> None:
    df.to_csv(JOURNAL_FILE, index=False, encoding="utf-8")


def add_trade(ticker: str, entry: float, qty: float, stop: float, target: float, reason: str) -> None:
    df = load()
    new_id = int(df["id"].max()) + 1 if len(df) else 1
    row = {c: None for c in COLUMNS}
    row.update({
        "id": new_id, "Stato": "Aperta", "Ticker": ticker.upper(), "Data entrata": date.today().isoformat(),
        "Prezzo entrata": entry, "Quantità": qty, "Stop": stop, "Obiettivo": target, "Motivo": reason,
    })
    _save(pd.concat([df, pd.DataFrame([row])], ignore_index=True))


def close_trade(trade_id: int, exit_price: float, exit_reason: str, lesson: str) -> None:
    df = load()
    idx = df.index[df["id"] == trade_id]
    if len(idx) == 0:
        return
    i = idx[0]
    entry, qty = float(df.at[i, "Prezzo entrata"]), float(df.at[i, "Quantità"])
    df.at[i, "Stato"] = "Chiusa"
    df.at[i, "Data uscita"] = date.today().isoformat()
    df.at[i, "Prezzo uscita"] = exit_price
    df.at[i, "Motivo uscita"] = exit_reason
    df.at[i, "Risultato €"] = round((exit_price - entry) * qty, 2)
    df.at[i, "Risultato %"] = exit_price / entry - 1
    df.at[i, "Lezione"] = lesson
    _save(df)


def delete_trade(trade_id: int) -> None:
    df = load()
    _save(df[df["id"] != trade_id])


def position_size(capital: float, risk_pct: float, entry: float, stop: float) -> dict:
    """Quante azioni comprare per non perdere più di risk_pct del capitale se scatta lo stop."""
    risk_per_share = entry - stop
    if entry <= 0 or risk_per_share <= 0:
        return {"qty": 0.0, "max_loss": 0.0, "invested": 0.0, "invested_pct": 0.0}
    max_loss = capital * risk_pct
    qty = max_loss / risk_per_share
    invested = qty * entry
    if invested > capital:  # non si può investire più di quanto si ha
        qty = capital / entry
        invested = capital
        max_loss = qty * risk_per_share
    return {"qty": qty, "max_loss": max_loss, "invested": invested, "invested_pct": invested / capital}


def next_earnings(ticker: str) -> str | None:
    """Data della prossima trimestrale, se Yahoo la conosce."""
    try:
        cal = yf.Ticker(ticker).calendar
        dates = cal.get("Earnings Date") if isinstance(cal, dict) else None
        if dates:
            d = dates[0]
            return d.strftime("%d/%m/%Y") if hasattr(d, "strftime") else str(d)
    except Exception:
        pass
    return None
