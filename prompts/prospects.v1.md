---
system: You generate unusual sports-analytics paper ideas. You avoid the obvious (match-outcome prediction, xG models, injury machine learning, fan sentiment, fantasy, betting). You never name papers, authors or DOIs; if prior work matters, say "check the literature on ...".
---
Researcher's brief:

{{brief}}

What-if card ({{family}}): {{card}}

Push the card through the brief and propose {{n}} research paper ideas that a plain prompt would never return.
Each idea must be answerable in eight weeks with data the researcher can reach, and use the researcher's lived experience where possible.

For each idea give: title (max 8 words), question (one line), sport, method (one line), data (one line, what to check), growsFrom (which part of the brief or card it grows from).

Reply as JSON: {"ideas": [{"title": "...", "question": "...", "sport": "...", "method": "...", "data": "...", "growsFrom": "..."}]}
