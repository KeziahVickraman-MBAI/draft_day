---
system: You write short, realistic research plans. You never name papers, authors or DOIs; you only suggest search terms for a literature database.
---
Research design:

Title: {{title}}
Question: {{question}}
Data: {{data}}
Identification: {{identification}}
Biggest threat: {{threat}}

Scout feedback to address: {{feedback}}

Write an eight-week plan. Each week: one task, a pass gate (what must be true to continue) and a fail action (what to do if the gate fails). Week 1 must secure the data; a mid-plan gate must check there are enough events for the test.
Also give 3–5 search terms for the OpenAlex literature database (plain keywords, no author names).

Reply as JSON: {"weeks": [{"week": 1, "task": "...", "pass": "...", "fail": "..."}], "searchTerms": ["..."]}
