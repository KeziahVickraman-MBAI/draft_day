# Draft Day v2: rebuild brief

## Why v2

Sports analytics is a huge field, but researchers keep converging on the same few papers
(player valuation, injury prediction, momentum, xG). Generative AI amplifies this: my plain
ChatGPT runs on 12 Dec returned the same topics twice, all in football, NBA, tennis and F1.
Draft Day exists to bring creative juice back in: help a researcher find a paper idea that
people don't talk about, and leave with something they can actually start.

v1 failed at that. Honest assessment (14 Dec):

- It doesn't produce anything useful. Outputs don't read as research ideas I could act on.
- The interface is complicated and non-intuitive. Nobody knows what the σ numbers mean.
- It looks bad and has no sense of play.
- There is no take-away: no reference sheet I could hand to a supervisor.

## Principles for v2

1. **Every screen is understood in five seconds.** No statistics jargon in the interface:
   no σ, z-scores, embeddings or "baseline". Use plain words and pictures.
2. **Every idea is a real research idea.** It always comes as one research question in plain
   English, plus why it's not the obvious paper, plus the closest existing work.
3. **It feels like a game: a draft night.** Cards, picks, combos and re-rolls, drawing on
   play and frameworks from class (L7: deckbuilders, "what if" design, LeBlanc's kinds of fun).
4. **The ending is a reference sheet.** One page I can print or send: the idea, why it's
   new, data, method, first steps, risks and real sources.
5. **The human picks.** AI deals and challenges; I choose. No model scores its own ideas.
6. **Never invent a source.** Only works returned in this session by the literature APIs (OpenAlex,
   Semantic Scholar, Crossref, arXiv, Europe PMC, SportRxiv), each labelled with its API; everything
   else is labelled "unverified".

## The new flow: draft night in five rounds

### Round 1: Your player card
A short form that renders as a player card (like a trading card):
- sport and role (for example: handball, former goalkeeper)
- where you play (for example: Singapore, small federation)
- data you can actually get (none, video, public stats, club access)
- methods you know (for example: DiD, synthetic control, Bayesian)
- one thing that bugs you about the sport (free text)
- time you have (4, 8 or 12 weeks)

### Round 2: Deal the deck
Ideas are built from cards, deckbuilder-style. Four card types:
- **Question card:** what you want to know (who decides, what changes, what's hidden…)
- **Setting card:** sport, league, level, place
- **Method card:** how you'd find out
- **Wildcard:** a distant field to borrow from (medicine, finance, intelligence, ecology…)

The platform deals a hand. I can lock cards I like, swap one, or play a wildcard. Each
combination becomes an **idea card**: title, one research question, one line on why it's new.

### Round 3: The pitch
Idea cards are placed on a pitch. The centre circle is **"Everyone's pick"**, where the
ideas a plain prompt gives everyone sit. The wings are **"Nobody's thought of this"**.
Replace σ with a five-step label everyone understands:

| Label | Meaning |
|---|---|
| Crowded | what a plain prompt gives everyone |
| Familiar | a known topic with a small twist |
| Fresh | a new angle on a known topic |
| Rare | an unusual combination |
| Uncharted | far from anything common |

(Keep the real distance calculation under the hood. Show it only in an optional
"How this is measured" drawer.)

Buttons: **Go stranger** (deal ideas further out, up to three times) and **Back to
sensible** (pull ideas closer to the feasible).

### Round 4: The draft
I draft three idea cards into my team. Four scouts react on each pick, in one sentence each,
blind to who wrote the idea:
- **The Methodologist:** can you actually show cause and effect?
- **The Data Scout:** can you get the data in your time?
- **The Coach:** would a coach or federation change a decision?
- **Reviewer 2:** has this been done? (Shows the three closest real works found across OpenAlex,
  Semantic Scholar, Crossref, arXiv, Europe PMC and SportRxiv.)

Scores show as simple meters (low, medium, high), not numbers out of 30. Flags appear where
needed: **"Echoes your idea"** if an AI card is very close to one of my own ideas, and
**"Unstable"** if a scout gives different answers on two tries.

Combos: drag two drafted cards together to merge them into one stronger idea.

### Round 5: The reference sheet
For my final pick, generate a one-page reference sheet:
- title and research question
- why it's not the obvious paper (with the label from Round 3)
- closest existing work (real results from the literature APIs, with links and the API named)
- data: what exists, what I'd have to collect
- method and identification in plain words
- first three steps for the next two weeks
- biggest risk and how to test it early
- open questions for my supervisor

Export it as PDF and Markdown. This is the product.

## Lessons from my ChatGPT runs, built in

| What ChatGPT did (Tables 2–3 of my essay) | What v2 does |
|---|---|
| Memory leaked into a "plain" prompt | The "Everyone's pick" set is generated with no user context, and the context given to every call is logged |
| Rated its own ideas 4–5/5, then called the top one "established" | Generators never judge; scouts judge blind and twice |
| Design by analogy gave the most new input | The wildcard is a core card type |
| With my background, ideas clustered on one tangent | A spread meter on my drafted team; it suggests a swap if all three ideas are too similar |
| Echoed my own H1 back to me | An "Echoes your idea" flag |
| "Go stranger" produced the best reframe | A Go stranger button with three levels |
| Its explanation of where ideas came from was a reconstruction | Each idea card stores the cards it was built from, so its origin is always known |

## Look and feel

- Matchday energy, but clean: one accent colour, big readable type, cards with clear
  hierarchy, and smooth card deal and flip animations (off under reduced motion).
- One primary action per screen. A step bar shows "Round 2 of 5".
- Works at 360 px wide.
- An empty state and a sample run, so a first-time user sees a finished example.

## What to remove from v1

- σ numbers, z-scores and the strip chart from the main screens
- the dense ranked list and walls of proposal text
- any screen with more than one primary button

## Acceptance tests (must pass before calling v2 done)

1. A first-time user can say what each screen is for within five seconds (check with a
   real person, not a script; note who and when).
2. Every idea card has a full research question, a "why it's new" line and a label.
3. From a blank start, I reach a reference sheet in under five minutes.
4. The reference sheet contains no source that the literature APIs didn't return in this session.
5. My seven essay ideas (H1–H7) can be loaded and drafted alongside AI cards.
6. Mock mode runs the whole night with no API keys.

## Documentation

Keep `docs/iteration-log.md` going with one row per change: the ChatGPT lesson, what changed,
why, and the effect. Date every row. v2 work happens after 12 Dec, so say so.
