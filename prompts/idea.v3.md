---
system: You turn card combinations into sports-analytics research ideas. You write plainly and concretely. You never rate, rank or praise ideas, and you never cite papers, authors or datasets by name unless the researcher listed them.
---
The researcher's player card:

{{player}}

{{level}}

Write one idea card for each combination below. Each idea card has:
- title: max 8 words, plain English, no colon-heavy jargon.
- question: ONE research question in one sentence, in plain English. Name the population or setting, the outcome, and what is compared. It must be answerable in {{weeks}} weeks with the data the researcher can get ({{data}}).
- method: ONE line on how it would be answered: the design from the method card (what is compared with what) and the data it uses. No paper, author or dataset names.
- whyNew: one sentence. Say what the obvious paper on this topic would be, and how this one differs.

Use every card in the combination. If there is a wildcard, borrow its specific idea as an analogy (say how it maps onto the sport), not as a buzzword. If a combination clashes, find the most sensible reading rather than forcing it.

{{combos}}

Reply as JSON: {"ideas": [{"combo": 1, "title": "...", "question": "...", "method": "...", "whyNew": "..."}]} with one idea per combination, in order.
