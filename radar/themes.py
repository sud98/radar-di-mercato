"""Collega le notizie dal mondo a temi di mercato e ai titoli che ne sono influenzati.

Ogni tema ha: parole chiave (in inglese, come le notizie), titoli collegati e il "perché".
Puoi aggiungere temi o titoli liberamente.
"""
from __future__ import annotations

import re

THEMES: dict[str, dict] = {
    "Petrolio ed energia": {
        "keywords": ["oil", "crude", "opec", "brent", "wti", "natural gas", "lng", "refinery"],
        "tickers": ["XOM", "CVX", "ENI.MI", "XLE"],
        "why": "Il prezzo di petrolio e gas muove direttamente i ricavi delle compagnie energetiche "
               "e i costi di trasporti, compagnie aeree e chimica.",
    },
    "Tassi e banche centrali": {
        "keywords": ["fed", "federal reserve", "ecb", "bce", "interest rate", "rate cut", "rate hike",
                     "powell", "lagarde", "inflation", "cpi", "treasury yield", "bond yield"],
        "tickers": ["JPM", "BAC", "ISP.MI", "UCG.MI", "TLT", "QQQ"],
        "why": "Tassi più alti aiutano i margini delle banche ma pesano sui titoli growth/tech "
               "e sulle obbligazioni a lunga scadenza; tassi più bassi fanno l'opposto.",
    },
    "Chip e intelligenza artificiale": {
        "keywords": ["chip", "chips", "semiconductor", "semiconductors", "nvidia", "artificial intelligence",
                     "ai", "data center", "tsmc", "export controls", "gpu"],
        "tickers": ["NVDA", "AMD", "TSM", "ASML", "SMH", "MSFT", "PLTR"],
        "why": "La domanda di chip per l'AI e le restrizioni all'export (USA-Cina) spostano molto "
               "le aspettative di crescita dei produttori di semiconduttori.",
    },
    "Big Tech e regolamentazione": {
        "keywords": ["apple", "microsoft", "google", "alphabet", "meta", "amazon", "netflix",
                     "antitrust", "big tech", "digital markets act"],
        "tickers": ["AAPL", "MSFT", "GOOGL", "META", "AMZN", "NFLX"],
        "why": "Cause antitrust, multe UE, lanci di prodotto e trimestrali delle grandi tech "
               "spostano interi indici (Nasdaq, S&P 500).",
    },
    "Auto ed elettrico": {
        "keywords": ["tesla", "electric vehicle", "electric vehicles", "ev", "evs", "automaker",
                     "automakers", "stellantis", "ferrari", "car sales"],
        "tickers": ["TSLA", "STLAM.MI", "RACE.MI"],
        "why": "Vendite di auto, incentivi all'elettrico e dazi sulle auto importate incidono "
               "su volumi e margini dei costruttori.",
    },
    "Geopolitica e difesa": {
        "keywords": ["war", "military", "defense", "defence", "nato", "missile", "ukraine", "russia",
                     "israel", "iran", "taiwan", "ceasefire", "attack"],
        "tickers": ["LMT", "RTX", "LDO.MI", "RHM.DE", "GLD"],
        "why": "Tensioni e conflitti aumentano la spesa militare e la domanda di beni rifugio (oro); "
               "un cessate il fuoco può produrre l'effetto opposto.",
    },
    "Dazi e commercio globale": {
        "keywords": ["tariff", "tariffs", "trade war", "trade deal", "import duties", "customs", "wto"],
        "tickers": ["AAPL", "TSLA", "STLAM.MI", "ASML", "SPY"],
        "why": "I dazi alzano i costi di chi produce all'estero e vende negli USA (o viceversa) "
               "e possono cambiare rapidamente il sentiment di tutto il mercato.",
    },
    "Farmaceutico e salute": {
        "keywords": ["fda", "drug", "vaccine", "pharma", "clinical trial", "obesity", "glp-1",
                     "wegovy", "ozempic", "mounjaro"],
        "tickers": ["LLY", "NVO", "PFE"],
        "why": "Approvazioni FDA, risultati di studi clinici e prezzi dei farmaci possono muovere "
               "i titoli farmaceutici anche del 10-20% in un giorno.",
    },
    "Crypto": {
        "keywords": ["bitcoin", "crypto", "cryptocurrency", "ethereum", "stablecoin", "btc"],
        "tickers": ["COIN", "MSTR", "BTC-USD"],
        "why": "Le aziende legate alle crypto amplificano i movimenti del Bitcoin, sia al rialzo che al ribasso.",
    },
    "Oro e beni rifugio": {
        "keywords": ["gold", "safe haven", "safe-haven", "precious metals", "silver"],
        "tickers": ["GLD", "NEM"],
        "why": "Nei momenti di paura o di dollaro debole gli investitori comprano oro e titoli minerari.",
    },
    "Consumi e retail": {
        "keywords": ["retail sales", "consumer spending", "consumer confidence", "walmart", "costco",
                     "black friday", "holiday sales", "shoppers"],
        "tickers": ["WMT", "COST", "AMZN", "KO"],
        "why": "I dati sui consumi indicano la salute dell'economia e influenzano grande distribuzione "
               "ed e-commerce.",
    },
}


def _pattern(keywords: list[str]) -> re.Pattern:
    escaped = sorted((re.escape(k) for k in keywords), key=len, reverse=True)
    return re.compile(r"\b(" + "|".join(escaped) + r")\b", re.IGNORECASE)


_PATTERNS = {name: _pattern(t["keywords"]) for name, t in THEMES.items()}


def match_themes(news: list[dict]) -> list[dict]:
    """Raggruppa le notizie per tema. Restituisce i temi ordinati per numero di notizie."""
    result = []
    for name, theme in THEMES.items():
        pat = _PATTERNS[name]
        hits = []
        for n in news:
            # Il titolo conta di più: cerchiamo solo lì per evitare falsi positivi dal riassunto.
            m = pat.search(n["title"])
            if m:
                hits.append({**n, "keyword": m.group(0).lower()})
        if hits:
            avg = sum(h["sentiment"] for h in hits) / len(hits)
            result.append({
                "theme": name,
                "why": theme["why"],
                "tickers": theme["tickers"],
                "news": hits,
                "count": len(hits),
                "avg_sentiment": avg,
            })
    return sorted(result, key=lambda r: r["count"], reverse=True)
