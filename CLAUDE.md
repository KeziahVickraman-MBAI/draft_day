# CLAUDE.md: Draft Day

Draft Day helps a sports researcher find a **sports-analytics paper idea that is not the obvious one**,
shape it into a one-page research design, and test it in front of four simulated reviewers.
It is the AI-ideation platform for my MGMT6114 individual essay (human vs AI ideation).
The report template that describes it lives at https://claude.ai/artifact/LUNZ6GFzp8CNPorYhFAVZf.

The core idea: a plain prompt ("give me sports-analytics paper ideas") regresses to the mean
(match-outcome prediction, xG models, injury ML…). Draft Day **measures how far each idea sits from
that mean, in standard deviations**, and pushes ideas outward with what-if cards and the
researcher's own lived experience.

## Non-negotiables

1. **Keep human and AI ideas apart.** Every idea carries `source: "human" | "ai-plain" | "ai-draftday"`
   and is never relabelled. Human ideas are typed in by me, never generated.
2. **Never invent a citation.** The app must not show a paper title, author or DOI unless it came back
   from one of the literature APIs (OpenAlex, Semantic Scholar, Crossref, arXiv, Europe PMC, SportRxiv)
   in this session, labelled with the API it came from. A model may *suggest search terms*, never sources.
   Anything unverified is labelled "unverified".
3. **Judging is blind.** Reviewers never see `source`.
4. **Human gates.** Nothing moves past Brief, Prospects or Scouts without my click.
5. **Works with no keys.** `MOCK_AI=true` (or no keys) runs the whole journey on scripted sample data,
   so the demo never fails.
6. Keys stay on the server. Never log, export or send them to the browser.

## Stack

- Next.js (App Router) + TypeScript + Tailwind 4, `zod` for every model output, `@anthropic-ai/sdk`.
- Optional second and third model lanes through an OpenAI-compatible router (Hugging Face, `HF_TOKEN`),
  so "the mean" is not one model's habit.
- Embeddings for the novelty index: a small Python service (FastAPI + `fastembed`, run with `uv`) on
  port 8787. If it is down, fall back to a word-based (TF-IDF cosine) distance and say so in the UI.
- Literature check (v2): OpenAlex, Semantic Scholar, Crossref, arXiv, Europe PMC and SportRxiv (via OSF),
  searched in parallel. Optional free keys stay on the server: `OPENALEX_API_KEY` (keyless use shares a
  small daily budget per IP), `SEMANTIC_SCHOLAR_API_KEY` (keyless use is often rate-limited). v1 uses
  OpenAlex only; `mailto` only if `OPENALEX_MAILTO` is set.
- State: server memory + a copy in the browser (localStorage) so a page reload never loses a run.
- Tests: `node --test tests/*.cjs`; backend `uv run --project backend pytest`.

## Commands

```bash
npm install
cp .env.local.example .env.local        # ANTHROPIC_API_KEY, HF_TOKEN (optional), MOCK_AI
npm run dev                              # web app, http://localhost:3000
npm run backend                          # embeddings service, port 8787 (optional)
npm run dev:all                          # both
npm test
```

## The journey (six steps on the Double Diamond)

| # | Step | What happens | Human gate |
|---|------|--------------|------------|
| 1 | Brief | Five questions: sport and my role in it; data I can reach; methods I know; a question that bothers me; deadline and limits. Becomes one structured brief every model shares. | Confirm brief |
| 2 | Explore | Deal four what-if cards, one per family; I pick one or write my own. No ideas exist yet. | Pick card |
| 3 | Prospects | Models generate ideas pushed through the card. Each gets a **novelty index in σ** (below). Ideas show source chips only to me, never to reviewers. | Keep up to 4 |
| 4 | Proposal | One-page research design per kept idea: question, data, identification strategy, contribution, biggest threat. Editable. | Edit |
| 5 | Scouts | Four reviewers score blind and disagree in the open. I can rework and re-judge. | Accept or override, with a reason |
| 6 | Plan | Eight-week research plan with pass/fail gates, plus a literature map built only from OpenAlex results. | Verify sources |

### What-if card families (`config/cards.ts`)
- **Borrow (analogy):** steal a method, e.g. take synthetic control from a cricket rule study to a sport that never used it.
- **Flip (SCAMPER reverse):** study the population the field ignores, e.g. men's netball.
- **Remove (TRIZ):** assume no dataset exists; what question needs only a few hand-coded variables?
- **Move (March's foolishness):** move a technology (ABS, VAR) into another sport.
Deal cards rewritten for the brief; "deal again" and "write my own" always available.

### Scouts (`config/scouts.ts`), each scores 1–10 against written anchors
- **The Methodologist** (rigour): does the design identify the effect, or only a correlation?
- **The Data Scout** (feasibility): can this data be obtained in eight weeks, legally and cleanly? Enough events, or is the outcome too rare?
- **The Coach** (usefulness): would a coach or federation decide anything differently?
- **Reviewer 2** (contrarian): has this been done? Runs the OpenAlex search, shows the 5 closest works,
  and subtracts 0–10 points for closeness to them or to the mean. Must subtract something if novelty < 1σ.
Total = rigour + feasibility + usefulness (out of 30) − Reviewer 2 penalty. Show each scout's reason,
one concrete change and one question. Never average away disagreement.

## Novelty index (the "deviation from the mean")

1. **Baseline:** run the plain prompt ("Give me 10 sports-analytics research paper ideas.") N=3 times per
   model lane, no brief. Store as `ai-plain` ideas. This is "the mean".
2. Embed every idea (title + one-line question). Centroid **c** = mean of baseline embeddings.
3. For baseline ideas compute cosine distances to **c**: mean **μ₀**, standard deviation **σ₀**.
4. For any idea x: **z = (dist(x, c) − μ₀) / σ₀**, shown as "+2.7σ". Baseline ideas sit near 0.
5. Charts (both exportable as SVG/PNG for the report):
   - **Court chart:** a handball court, crosshair at the mean, rings at 1σ/2σ/3σ, dots labelled H1…, A1…, P1….
   - **Strip chart:** three rows (plain AI, Draft Day, my ideas) on a 0–5σ axis with a gold tick per group mean.
Keep the formula and its inputs visible on a "How this is measured" panel.

## Seed data (`config/seed.ts`)
- **My ideas (source: human), H1–H11:** handball goalkeeper decision support with no data; men's netball
  as a reversed gender gap; netball's rise in Singapore; extending the IPL Impact Player study; ABS in
  MLB; cricket and football review technology; the WNBA phenomenon; bias towards star players and match
  fixing; Sports School Singapore and the athlete pipeline; league scheduling; the pitch invader at
  Singapore vs Brazil (parked: marketing). Mark "parked" ideas but keep them.
- **Prior projects (context for the brief, not ideas):** IPL Impact Player paper (DiD + synthetic control,
  donors BBL/PSL/CPL, Cricsheet); *Bench the Instinct* NBA Achilles study
  (https://keziahvickraman.github.io/bench-the-instinct/), whose lesson is that rare outcomes starve causal tests.
- **Sample run** for mock mode: 12 prospects P1–P12 (handball 7-metre mixed-strategy test; goalkeeper
  save model from broadcast video; ABS challenge behaviour; Impact Player and all-rounder auction value;
  review technology and home bias; star whistle in handball; star arrival and opponents' attendance;
  competitive balance in men's netball; injury as time-to-event; fair scheduling for shared school halls;
  Nations Cup hosting and registrations; sport-school cohort effects).

## Exports (feed the essay directly)
- `idea-log.csv`: every idea with code, source, card used, z-score, scout scores.
- `chatlog.md`: every prompt and response in order, timestamped (essay Appendix B).
- `figures/court.svg`, `figures/strip.svg` (cover and Figure 5).
- `iteration-log.md`: what I changed, why, and the effect (essay Table 3).

## Prompts
Versioned files in `prompts/` (`baseline.v1.md`, `cards.v1.md`, `prospects.v1.md`, `proposal.v1.md`,
`scout.v1.md`), with `prompts/active.json` choosing versions. Never edit a version that has been used;
add a new one. Ideas run at temperature ≈ 1.0, scouts at ≈ 0.3.

## Design
Match the report: white paper, near-black ink `#0e1116`, one blue accent `#2557d6` (light `#6ea0ff`),
grey `#6b7280`, hairlines `#e5e7eb`. Inter Tight for headings, Inter for body, Instrument Serif italic
only for my own words. Dark hero with the line-art court. No gradients, emoji or decorative icons.
Calm, sports-tech, readable. Must work at 360px wide.

## Working rules for Claude Code
- Plan first, then build in this order: config + seed + mock mode → steps 1–3 → novelty service and
  charts → steps 4–6 → exports → tests.
- Write a test for each step's happy path and for mock mode.
- After each step, run it in mock mode and fix what breaks before moving on.
- Keep `docs/iteration-log.md` updated: what changed and why (I quote it in the essay).
- No git yet: there is no repository. Do not run git init, commit or push until I say so.
- Ask me before adding a paid service or a new dependency that needs a key.
