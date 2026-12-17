"""Download dei prezzi storici da Yahoo Finance."""
from __future__ import annotations

import pandas as pd
import yfinance as yf

FIELDS = ["Open", "High", "Low", "Close", "Volume"]


def load_prices(tickers: list[str], period: str = "2y", interval: str = "1d") -> dict[str, pd.DataFrame]:
    """Restituisce {ticker: DataFrame OHLCV}. I ticker senza dati vengono saltati."""
    tickers = [t.strip().upper() for t in tickers if t.strip()]
    if not tickers:
        return {}
    raw = yf.download(
        tickers,
        period=period,
        interval=interval,
        group_by="ticker",
        auto_adjust=True,
        progress=False,
        threads=True,
    )
    out: dict[str, pd.DataFrame] = {}
    for t in tickers:
        try:
            if isinstance(raw.columns, pd.MultiIndex):
                if t in raw.columns.get_level_values(0):
                    sub = raw[t]
                elif t in raw.columns.get_level_values(1):
                    sub = raw.xs(t, axis=1, level=1)
                else:
                    continue
            else:
                sub = raw
            sub = sub[[c for c in FIELDS if c in sub.columns]].dropna(subset=["Close"])
            if len(sub) > 30:
                sub.index = pd.to_datetime(sub.index).tz_localize(None)
                out[t] = sub.astype(float)
        except (KeyError, ValueError):
            continue
    return out


def to_weekly(df: pd.DataFrame) -> pd.DataFrame:
    """Converte barre giornaliere in barre settimanali (chiusura il venerdì)."""
    agg = {"Open": "first", "High": "max", "Low": "min", "Close": "last", "Volume": "sum"}
    return df.resample("W-FRI").agg(agg).dropna(subset=["Close"])
