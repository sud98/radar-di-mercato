"""Segnali di pericolo: controlli sulla salute dell'azienda e sulla negoziabilità del titolo.

Non dicono se un titolo salirà o scenderà: avvisano quando ci sono i sintomi tipici
delle aziende in difficoltà (debiti, perdite, cassa che si consuma, notizie di insolvenza)
o quando il titolo è così poco scambiato che potrebbe essere difficile venderlo.

Livelli: 🔴 pericolo (almeno un segnale grave o tanti segnali insieme),
         🟡 attenzione, 🟢 nessun segnale.
"""
from __future__ import annotations

import math
import re

import pandas as pd
import yfinance as yf

DANGER_WORDS = re.compile(
    r"\b(insolven\w*|bankrupt\w*|chapter 11|going concern|default(s|ed)? on|missed (a |an )?(interest|debt|bond) payment|"
    r"debt restructuring|creditor protection|enters administration|liquidation|"
    r"delisting|delisted|fallimento|concordato|insolvenz\w*|sanierung\w*)\b",
    re.IGNORECASE,
)


def _num(x) -> float:
    try:
        v = float(x)
        return v if math.isfinite(v) else float("nan")
    except (TypeError, ValueError):
        return float("nan")


def _row(df: pd.DataFrame | None, names: list[str]) -> list[float]:
    """Valori annuali di una voce di bilancio, dal più recente al più vecchio."""
    if df is None or df.empty:
        return []
    for n in names:
        if n in df.index:
            return [v for v in (_num(x) for x in df.loc[n].tolist()) if not math.isnan(v)]
    return []


def fundamentals(ticker: str) -> dict:
    """Scarica i dati di bilancio essenziali (dizionario semplice, adatto alla cache)."""
    out: dict = {"ok": False}
    try:
        t = yf.Ticker(ticker)
        info = t.info or {}
        for k in ["marketCap", "totalDebt", "totalCash", "debtToEquity", "currentRatio",
                  "priceToBook", "currency", "quoteType"]:
            out[k] = info.get(k)
        try:
            inc = t.income_stmt
        except Exception:
            inc = None
        try:
            cf = t.cashflow
        except Exception:
            cf = None
        out["net_income"] = _row(inc, ["Net Income", "Net Income Common Stockholders"])
        out["revenue"] = _row(inc, ["Total Revenue", "Operating Revenue"])
        out["op_cash_flow"] = _row(cf, ["Operating Cash Flow", "Cash Flow From Continuing Operating Activities"])
        out["ok"] = True
    except Exception:
        pass
    return out


def _fmt_money(v: float, cur: str | None) -> str:
    cur = {"EUR": "€", "USD": "$"}.get(cur or "", cur or "")
    if abs(v) >= 1e9:
        return f"{v / 1e9:.1f} mld {cur}"
    if abs(v) >= 1e6:
        return f"{v / 1e6:.1f} mln {cur}"
    return f"{v:,.0f} {cur}"


def assess(fund: dict, prices: pd.DataFrame | None, news: list[dict] | None = None) -> dict:
    """Restituisce {"level": icona+testo, "severity": 0/1/2, "flags": [(gravità, titolo, spiegazione)]}."""
    flags: list[tuple[int, str, str]] = []
    cur = fund.get("currency")
    is_fund = fund.get("quoteType") in ("ETF", "MUTUALFUND", "CRYPTOCURRENCY", "INDEX")

    # --- Notizie di insolvenza / default ---
    for n in news or []:
        m = DANGER_WORDS.search(f"{n.get('title', '')} {n.get('summary', '')}")
        if m:
            flags.append((2, f"Notizie di crisi finanziaria (\"{m.group(0)}\")",
                          f"Titolo della notizia: \"{n['title']}\". Insolvenza, default o ristrutturazione del debito "
                          "di solito significano che gli azionisti sono gli ultimi a essere pagati e rischiano di perdere tutto."))
            break

    if fund.get("ok") and not is_fund:
        debt, cash, mcap = _num(fund.get("totalDebt")), _num(fund.get("totalCash")), _num(fund.get("marketCap"))

        # --- Debiti ---
        if debt > 0 and not math.isnan(cash):
            if cash < 0.1 * debt and not math.isnan(mcap) and debt > 0.5 * mcap:
                flags.append((2, "Debiti molto alti rispetto a cassa e valore in borsa",
                              f"Debiti {_fmt_money(debt, cur)}, cassa solo {_fmt_money(cash, cur)}, valore in borsa "
                              f"{_fmt_money(mcap, cur)}. Se i ricavi non bastano a pagare gli interessi l'azienda deve "
                              "chiedere nuovi soldi alle banche o agli azionisti."))
            elif debt > 3 * cash and _num(fund.get("debtToEquity")) > 150:
                flags.append((1, "Indebitamento elevato",
                              f"Debiti {_fmt_money(debt, cur)} contro {_fmt_money(cash, cur)} di cassa; i debiti superano "
                              f"di {_num(fund.get('debtToEquity')) / 100:.1f} volte il patrimonio."))

        cr = _num(fund.get("currentRatio"))
        if cr < 1:
            flags.append((1, "Debiti a breve più alti dei soldi disponibili a breve",
                          f"Rapporto corrente {cr:.2f} (sotto 1): nei prossimi 12 mesi deve pagare più di quanto "
                          "ha in cassa, crediti e magazzino."))

        # --- Perdite ---
        ni = fund.get("net_income") or []
        losses = 0
        for v in ni:
            if v < 0:
                losses += 1
            else:
                break
        if losses >= 2:
            flags.append((1, f"In perdita da {losses} anni di fila",
                          "Perdere soldi per anni consuma il patrimonio. Per un'azienda giovane in forte crescita può "
                          "essere normale, per un'azienda matura è un campanello d'allarme."))

        # --- Ricavi in calo ---
        rev = fund.get("revenue") or []
        if len(rev) >= 3 and rev[-1] > 0 and rev[0] / rev[min(3, len(rev) - 1)] - 1 < -0.15:
            n_years = min(3, len(rev) - 1)
            change = rev[0] / rev[n_years] - 1
            flags.append((1, f"Ricavi in calo ({change:+.0%} in {n_years} anni)",
                          "Vende meno di qualche anno fa: il mercato dei suoi prodotti si sta restringendo "
                          "o sta perdendo clienti."))

        # --- Cassa bruciata ---
        ocf = fund.get("op_cash_flow") or []
        if ocf and ocf[0] < 0:
            flags.append((1, "L'attività consuma cassa",
                          f"Il flusso di cassa operativo dell'ultimo anno è negativo ({_fmt_money(ocf[0], cur)}): "
                          "l'attività normale non si paga da sola."))

        # --- Dimensione ---
        if 0 < mcap < 50e6:
            flags.append((1, f"Azienda molto piccola (vale {_fmt_money(mcap, cur)} in borsa)",
                          "Le micro-aziende sono seguite da pochi analisti, hanno meno informazioni pubbliche "
                          "e possono muoversi del 20-50% in pochi giorni."))

        pb = _num(fund.get("priceToBook"))
        if 0 < pb < 0.3:
            flags.append((1, f"Quota a una frazione del patrimonio contabile (P/B {pb:.2f})",
                          "Il mercato non crede ai valori di bilancio: spesso succede quando si teme che "
                          "quel patrimonio andrà perso o servirà a pagare i debiti."))

    # --- Dati di prezzo: liquidità e crollo ---
    if prices is not None and len(prices) > 50:
        traded = float((prices["Close"] * prices["Volume"]).iloc[-50:].mean())
        if 0 < traded < 10_000:
            flags.append((2, "Scambi quasi inesistenti",
                          f"In media si scambiano circa {_fmt_money(traded, cur)} al giorno: potresti non riuscire a "
                          "vendere quando vuoi, o solo a un prezzo molto più basso."))
        elif 0 < traded < 100_000:
            flags.append((1, "Titolo poco scambiato",
                          f"In media circa {_fmt_money(traded, cur)} al giorno: comprare o vendere può spostare il prezzo."))
        hi = float(prices["High"].iloc[-252:].max())
        last = float(prices["Close"].iloc[-1])
        if hi > 0 and last / hi - 1 < -0.7:
            flags.append((1, f"Crollato del {abs(last / hi - 1):.0%} dal massimo dell'ultimo anno",
                          "Un calo così ampio di solito riflette un problema serio dell'azienda, non solo il "
                          "nervosismo del mercato."))

    severe = sum(1 for f in flags if f[0] == 2)
    mild = sum(1 for f in flags if f[0] == 1)
    if severe or mild >= 4:
        level, sev = "🔴 Pericolo", 2
    elif mild:
        level, sev = "🟡 Attenzione", 1
    else:
        level, sev = "🟢 Nessun segnale", 0
    flags.sort(key=lambda f: -f[0])
    return {"level": level, "severity": sev, "flags": flags, "data_ok": bool(fund.get("ok"))}
