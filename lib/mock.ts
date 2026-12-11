// Scripted answers for MOCK_AI (and the fallback when a live call fails).
// Mock text never names a paper, author or DOI.
import { dealDefault } from "../config/cards.ts";
import { MOCK_BASELINE_RUNS, MOCK_PROSPECTS, MOCK_SCOUT_SCORES } from "../config/seed.ts";
import type { BaselineOut, Brief, CardsOut, Idea, LitWork, PlanOut, ProposalOut, ProspectsOut, ScoutId, ScoutOut } from "./types.ts";
import { tokenize } from "./novelty.ts";

export function mockBaseline(runIndex: number): BaselineOut {
  return { ideas: MOCK_BASELINE_RUNS[runIndex % MOCK_BASELINE_RUNS.length] };
}

export function mockCards(brief: Brief, dealNo: number): CardsOut {
  return { cards: dealDefault(brief, dealNo).map(({ family, title, prompt }) => ({ family, title, prompt })) };
}

export function mockProspects(): ProspectsOut {
  return {
    ideas: MOCK_PROSPECTS.map(({ title, question, sport, method, data, growsFrom }) => ({ title, question, sport, method, data, growsFrom })),
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

const SPECIAL: Record<string, ProposalOut> = {
  P1: {
    question:
      "On 7-metre throws in elite handball, do throwers and goalkeepers mix their choices (corner, height) so that the scoring rate is equal across options, as a mixed-strategy equilibrium predicts?",
    data:
      "Hand-code 400–600 seven-metre throws from public broadcast video of EHF Champions League and national-team matches: thrower, goalkeeper, footedness, target zone, goalkeeper's first move, outcome. Cross-check scores against EHF/IHF match reports. About two weeks of coding at 40 throws per hour.",
    identification:
      "Two testable predictions: (1) equal success rates across each thrower's chosen zones; (2) no serial correlation in a thrower's choices. Pearson and runs tests per player-pair, pooled with a random-effects model. The key assumption is that throwers and goalkeepers know each other's tendencies, so restrict to repeat pairings.",
    contribution:
      "The first equilibrium test of the 7-metre duel, which differs from football penalties because the goalkeeper can wait. A goalkeeper coach gets a per-thrower tendency sheet built from video alone.",
    threat:
      "Too few repeat thrower–goalkeeper pairs. Check in week 2: if fewer than 30 pairs have 8+ throws, pool by thrower and treat goalkeepers as exchangeable.",
  },
  P4: {
    question:
      "Did the 2023 Impact Player rule lower the auction price paid for all-rounders in the IPL, relative to what other T20 leagues paid?",
    data:
      "IPL auction results 2018–2025 (public), player roles and ball-by-ball usage from Cricsheet, and draft/auction outcomes from BBL, PSL and CPL as donors. Roughly 600 IPL player-auction records.",
    identification:
      "Synthetic control on the all-rounder price premium (all-rounder price minus specialist price, by season), with donor leagues that did not adopt the rule. Placebo tests on fake treatment years and on bowlers-only premiums.",
    contribution:
      "Extends my all-rounder deployment paper from the field to the market: if teams stopped paying for all-rounders, the rule changed talent valuation, not just tactics. Useful to franchises and to boards weighing the rule.",
    threat:
      "Donor leagues price players very differently (drafts versus auctions). Check pre-period fit; if RMSPE is poor, switch to a within-IPL DiD between all-rounders and specialists.",
  },
};

export function mockProposal(idea: Idea): ProposalOut {
  if (SPECIAL[idea.code]) return SPECIAL[idea.code];
  const data = idea.data || "Public match reports and hand-coded video where needed";
  const method = idea.method || "a difference-in-differences or matched comparison";
  return {
    question: idea.question.endsWith("?") ? idea.question : `${idea.question}: what is the effect, and for whom?`,
    data: `${data}. Target at least 300 events so the main comparison has power; budget two weeks to collect and clean.`,
    identification: `Use ${method.charAt(0).toLowerCase()}${method.slice(1)}. The key assumption is that treated and comparison units would have moved together without the change; test it with pre-period trends and a placebo outcome.`,
    contribution: `A new angle on ${idea.sport || "the sport"} that grows from ${idea.growsFrom || "lived experience"}; a coach or federation could use the result to change a concrete decision.`,
    threat: "Too few events or a confounding change at the same time. Count events in week 2 and look for other rule changes in the same season.",
  };
}

export function mockScout(scout: ScoutId, idea: Idea, z: number | undefined, closest: LitWork[]): ScoutOut {
  const h = hash(idea.code + idea.title);
  const table = MOCK_SCOUT_SCORES[idea.code];
  const fallback: [number, number, number] = [4 + (h % 4), 4 + ((h >> 3) % 4), 4 + ((h >> 6) % 4)];
  const [r, f, u] = table || fallback;
  switch (scout) {
    case "methodologist":
      return {
        score: r,
        reason: r >= 7 ? "There is a clear source of variation and a testable assumption." : "As written this mostly describes a correlation; the comparison group is not yet defined.",
        change: "State the identifying assumption in one sentence and add a placebo test.",
        question: "What would the result look like if your assumption were false?",
      };
    case "data":
      return {
        score: f,
        reason: f >= 7 ? "The data is public and the event count looks sufficient." : "Access is uncertain and the outcome may be too rare for a causal test in eight weeks.",
        change: "Count the events in a one-week pilot before committing.",
        question: "Who owns this data, and what does the licence allow?",
      };
    case "coach":
      return {
        score: u,
        reason: u >= 7 ? "A coach could change preparation or selection next season." : "Interesting, but I cannot see which match-day decision changes.",
        change: "Name the decision-maker and the decision the result would change.",
        question: "Which coach would read this, and what would they do on Monday?",
      };
    case "reviewer2": {
      let pen = z === undefined ? 6 : z < 1 ? 6 : z < 2 ? 4 : z < 3 ? 2 : 1;
      const titleTokens = new Set(tokenize(idea.title + " " + idea.question));
      const overlap = closest.length
        ? Math.max(...closest.map((w) => tokenize(w.title).filter((t) => titleTokens.has(t)).length))
        : 0;
      if (overlap >= 3) pen += 2;
      else if (overlap === 2) pen += 1;
      return {
        score: pen,
        reason:
          (z !== undefined && z < 1 ? "This sits within 1σ of the obvious paper. " : "") +
          (closest.length
            ? overlap >= 2
              ? "The nearest works returned by OpenAlex overlap with the question."
              : "The nearest works returned by OpenAlex are only loosely related."
            : "The literature check could not run, so I cannot clear it of prior work."),
        change: "Say in one sentence what the five closest works do not do.",
        question: "Which of the closest works is the one a referee would cite against you?",
      };
    }
  }
}

export function mockPlan(idea: Idea, proposal: ProposalOut): PlanOut {
  const terms = tokenize(idea.title).slice(0, 4).join(" ");
  return {
    weeks: [
      { week: 1, task: `Secure the data: ${proposal.data.split(".")[0]}.`, pass: "Data in hand or written access confirmed.", fail: "Switch to the public subset or the backup source." },
      { week: 2, task: "Pilot: collect a 10% sample and count events.", pass: "Projected events ≥ 300 (or the power target).", fail: "Widen seasons or competitions, or reframe the outcome." },
      { week: 3, task: "Build the full dataset and codebook; second-coder check on 10%.", pass: "Inter-coder agreement ≥ 0.8.", fail: "Tighten the codebook and recode the pilot." },
      { week: 4, task: "Descriptives and pre-period checks for the identifying assumption.", pass: "Assumption holds on pre-trends or balance.", fail: "Change comparison group or method (see threat)." },
      { week: 5, task: "Main estimate.", pass: "Model runs; estimate and uncertainty reported.", fail: "Simplify the model; report descriptively." },
      { week: 6, task: "Robustness: placebo, alternative definitions, leave-one-out.", pass: "Main result survives at least two checks.", fail: "Report as fragile and say why." },
      { week: 7, task: "Write up; show a coach or federation contact the one-page result.", pass: "They can name a decision it informs.", fail: "Reframe the contribution section." },
      { week: 8, task: "Literature map check and final edit; verify every source by hand.", pass: "Every cited work verified against OpenAlex and the original.", fail: "Drop any source you cannot verify." },
    ],
    searchTerms: [terms, `${idea.sport || "sport"} ${tokenize(idea.method || "").slice(0, 2).join(" ")}`.trim()].filter(Boolean),
  };
}
