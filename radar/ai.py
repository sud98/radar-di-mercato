"""Prepara un testo da incollare in un assistente AI gratuito o già in abbonamento
(Copilot, ChatGPT, Claude, Gemini...). Nessuna chiave API, nessun costo.
"""
from __future__ import annotations

INSTRUCTIONS = """Sei un analista finanziario che spiega i mercati a una persona alle prime armi, in italiano semplice.
Qui sotto trovi i dati di prezzo recenti di un titolo e le ultime notizie che lo riguardano.
Puoi anche cercare sul web notizie più recenti su questo titolo, se ne hai la possibilità.

Rispondi con questi titoletti:
1. Cosa è successo: i fatti principali, distinguendo i fatti dalle opinioni dei giornalisti.
2. Perché il prezzo si è mosso così: collega le notizie al movimento del prezzo. Se non lo spiegano, dillo.
3. Tocca i guadagni futuri dell'azienda? Rispondi "Sì", "Probabilmente no" o "Non è chiaro" e spiega perché.
   Un calo dovuto a qualcosa che non cambia i guadagni futuri (scandalo personale, panico generale) tende a essere
   più temporaneo di un calo dovuto a frodi, perdita di clienti, prodotti superati o debiti.
4. Cosa prevede l'azienda stessa: cerca la guidance dell'ultima trimestrale (ricavi, utili o margini attesi
   per il prossimo trimestre o anno) e dimmi se è stata alzata, confermata o abbassata. Confrontala con le stime
   degli analisti qui sotto. Se non la trovi, dillo.
5. Cosa osservare nelle prossime settimane: 2-4 punti concreti, inclusi supporti e resistenze indicati.
6. Rischi: cosa potrebbe andare storto in entrambe le direzioni.

Regole: non dirmi di comprare o vendere, spiegami e basta. Spiega ogni termine tecnico. Massimo 500 parole."""


def build_prompt(ticker: str, facts: str, news: list[dict]) -> str:
    news_text = "\n".join(
        f"- [{n['date'].strftime('%d/%m/%Y') if n.get('date') else '?'}] {n['title']}"
        + (f" ({n['source']})" if n.get("source") else "")
        for n in news[:12]
    ) or "(nessuna notizia disponibile)"
    return f"{INSTRUCTIONS}\n\n=== TITOLO: {ticker} ===\n\nDati di prezzo:\n{facts}\n\nUltime notizie:\n{news_text}"
