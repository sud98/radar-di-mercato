"""Notizie: per singolo titolo (Yahoo Finance) e dal mondo (feed RSS), con sentiment."""
from __future__ import annotations

import html
import re
from datetime import datetime, timezone

import feedparser
import yfinance as yf
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

# Fonti RSS internazionali (in inglese, così il sentiment funziona).
WORLD_FEEDS = {
    "CNBC Top News": "https://www.cnbc.com/id/100003114/device/rss/rss.html",
    "CNBC World": "https://www.cnbc.com/id/100727362/device/rss/rss.html",
    "CNBC Economy": "https://www.cnbc.com/id/20910258/device/rss/rss.html",
    "MarketWatch": "https://feeds.content.dowjones.io/public/rss/mw_topstories",
    "Yahoo Finance": "https://finance.yahoo.com/news/rssindex",
}

# Parole tipiche della finanza che VADER (pensato per i social) non pesa bene.
FINANCE_LEXICON = {
    "beat": 1.5, "beats": 1.5, "upgrade": 2.0, "upgraded": 2.0, "outperform": 1.5,
    "surge": 2.0, "surges": 2.0, "soar": 2.0, "soars": 2.0, "rally": 1.5, "rallies": 1.5,
    "record": 1.0, "bullish": 2.0, "buyback": 1.5, "raises": 1.0, "approval": 1.5,
    "miss": -1.5, "misses": -1.5, "downgrade": -2.0, "downgraded": -2.0, "underperform": -1.5,
    "plunge": -2.5, "plunges": -2.5, "tumble": -2.0, "tumbles": -2.0, "slump": -2.0,
    "selloff": -2.0, "sell-off": -2.0, "bearish": -2.0, "layoffs": -1.5, "lawsuit": -1.5,
    "probe": -1.5, "investigation": -1.5, "recall": -1.5, "bankruptcy": -3.0, "default": -2.0,
    "tariff": -1.0, "tariffs": -1.0, "sanctions": -1.0, "recession": -2.0, "cuts": -0.5,
    "warns": -1.5, "warning": -1.5, "fraud": -3.0,
}

_analyzer: SentimentIntensityAnalyzer | None = None


def _get_analyzer() -> SentimentIntensityAnalyzer:
    global _analyzer
    if _analyzer is None:
        _analyzer = SentimentIntensityAnalyzer()
        _analyzer.lexicon.update(FINANCE_LEXICON)
    return _analyzer


def sentiment(text: str) -> float:
    """Da -1 (molto negativo) a +1 (molto positivo)."""
    if not text:
        return 0.0
    return float(_get_analyzer().polarity_scores(text)["compound"])


def _clean(text: str | None) -> str:
    if not text:
        return ""
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def _parse_date(value) -> datetime | None:
    if value is None:
        return None
    try:
        if isinstance(value, (int, float)):
            return datetime.fromtimestamp(value, tz=timezone.utc)
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (ValueError, OSError):
        return None


def _normalize_yf_item(item: dict) -> dict | None:
    c = item.get("content", item)
    title = _clean(c.get("title"))
    if not title:
        return None
    summary = _clean(c.get("summary") or c.get("description"))
    url = (
        (c.get("canonicalUrl") or {}).get("url")
        or (c.get("clickThroughUrl") or {}).get("url")
        or item.get("link")
    )
    publisher = (c.get("provider") or {}).get("displayName") or item.get("publisher") or ""
    date = _parse_date(c.get("pubDate") or item.get("providerPublishTime"))
    return {
        "title": title,
        "summary": summary,
        "url": url,
        "source": publisher,
        "date": date,
        "sentiment": sentiment(f"{title}. {summary}"),
    }


def ticker_news(ticker: str, limit: int = 15) -> list[dict]:
    """Ultime notizie collegate a un titolo."""
    try:
        raw = yf.Ticker(ticker).news or []
    except Exception:
        return []
    items = [n for n in (_normalize_yf_item(i) for i in raw[:limit]) if n]
    return sorted(items, key=lambda n: n["date"] or datetime.min.replace(tzinfo=timezone.utc), reverse=True)


def world_news() -> list[dict]:
    """Notizie generali da più fonti, senza duplicati, più recenti prima."""
    seen: set[str] = set()
    items: list[dict] = []
    for source, url in WORLD_FEEDS.items():
        try:
            feed = feedparser.parse(url)
        except Exception:
            continue
        for e in feed.entries[:40]:
            title = _clean(e.get("title"))
            key = title.lower()[:80]
            if not title or key in seen:
                continue
            seen.add(key)
            summary = _clean(e.get("summary"))
            date = None
            if e.get("published_parsed"):
                date = datetime(*e.published_parsed[:6], tzinfo=timezone.utc)
            items.append({
                "title": title,
                "summary": summary,
                "url": e.get("link"),
                "source": source,
                "date": date,
                "sentiment": sentiment(f"{title}. {summary}"),
            })
    return sorted(items, key=lambda n: n["date"] or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
