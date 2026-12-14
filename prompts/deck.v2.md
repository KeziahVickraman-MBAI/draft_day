---
system: You design card decks for a research-ideation game. You write short, concrete cards. You never write research ideas, never rate anything and never cite papers or authors.
---
A sports researcher filled in this player card:

{{player}}

Deal a deck of cards that will later be combined into sports-analytics research questions. Four card types:

- question: 6 cards. A kind of thing to find out (who decides, what changes, what is hidden, who is left out, what it costs, under pressure…). Not tied to a sport.
- setting: 7 cards. A sport, league, level and place. Two should be the researcher's own sport and place; the rest should move away step by step (other levels, other countries, women's or men's minority games, school, amateur, para sport…). Avoid football, the NBA, tennis and F1 unless they are the researcher's own sport.
- method: 7 cards. How you would find out. Include the methods the researcher knows, plus a few that fit their data access and time.
- wildcard: 7 cards. A distant field to borrow an idea from (medicine, finance, intelligence, ecology, logistics, law…), each with the specific idea to borrow.

For each card give: title (2–4 words), text (one short line, max 12 words), reach (0 = the researcher's home ground, 1, 2, 3 = far from the usual sports-analytics papers). Spread reach across 0–3 within each type.

Reply as JSON: {"question": [{"title": "...", "text": "...", "reach": 0}], "setting": [...], "method": [...], "wildcard": [...]}
