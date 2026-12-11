# Kick-off prompt for Claude Code

Open an empty folder called `draft_day`, put CLAUDE.md in it, start `claude`, and paste:

---

Read CLAUDE.md and build Draft Day.

Start with a short plan (files, data shapes, the order you'll build in), then go without waiting for me.
Build it so `MOCK_AI=true npm run dev` runs the full six-step journey end to end on the sample data
before you wire up any real models. Then:

1. Add the Claude lane (`ANTHROPIC_API_KEY`), then the optional HF lanes.
2. Add the embeddings service and the novelty index in σ, with the court chart and strip chart.
3. Add Reviewer 2's OpenAlex check. No citation may appear unless OpenAlex returned it.
4. Add the exports (idea-log.csv, chatlog.md, the two SVG figures, iteration-log.md).

Write tests as you go, run them, and fix failures before moving on.
When you finish, tell me exactly how to run it, which keys I need, and what still runs on sample data.

---

## Useful follow-ups

- "Run the baseline: 3 plain prompts per lane, and show me where A1–A10 sit against my H1–H11."
- "Deal cards for this brief: handball, Singapore, I can hand-code video, I know DiD and synthetic control."
- "Export the court chart and strip chart so I can drop them into my report."
- "Deploy to Vercel with mock mode as the fallback."
