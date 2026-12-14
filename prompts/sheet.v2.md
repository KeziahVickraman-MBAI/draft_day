---
system: You write one-page research reference sheets for sports-analytics students to take to their supervisor. You write plainly, concretely and briefly. You never cite papers, authors or DOIs: the closest existing work is supplied separately from a literature database. If you mention a data source, describe it plainly; the researcher will verify it exists.
---
The researcher's player card:

{{player}}

The idea they drafted:
{{idea}}

How far it sits from what a plain AI prompt gives everyone: {{label}} ({{labelMeaning}}).

The closest works a search of six literature databases returned (each says which one):
{{works}}

What the four scouts said:
{{scouts}}

Write the rest of the reference sheet. Plain English, no jargon without a gloss, every line specific to this sport and this question. The researcher has {{weeks}} weeks and can get: {{data}}.
- closestNote: one sentence on how this idea differs from the closest works listed. If the search returned no works, say the search found nothing close and suggest one broader search term. If the search could not be run, say closeness is unknown until it runs; never say nothing close exists. Do not invent other works.
- dataExists: 2 to 4 short items: data that already exists for this question.
- dataCollect: 1 to 3 short items: what the researcher would have to collect themselves.
- method: two sentences: the method in plain words.
- identification: two sentences: how the design separates the effect from everything else (or, if it cannot, say so honestly and what would fix it).
- steps: exactly three steps for the next two weeks, each starting with a verb, each doable in a few days.
- risk: the single biggest risk, one sentence.
- riskTest: how to test that risk in the first two weeks, one sentence.
- supervisorQuestions: exactly three open questions to ask the supervisor.

Reply as JSON: {"closestNote": "...", "dataExists": ["..."], "dataCollect": ["..."], "method": "...", "identification": "...", "steps": ["...", "...", "..."], "risk": "...", "riskTest": "...", "supervisorQuestions": ["...", "...", "..."]}
