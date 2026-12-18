// Round 4: the four scouts. Each reacts to a pick in one sentence with a low / medium / high meter.
// Scouts are blind: they see the idea's title, research question and method (plus the researcher's time,
// data access and methods). Never the code, the source, the "why it's new" line or the cards it came from.
// Every idea gets the same three lines, "Method: not stated" included, so the layout never hints at who wrote it.
// The content can: until I type methods for my ideas, "not stated" turns up mostly on mine, and scout.v3 lets a
// missing method count. That is a judgement on what is written, but it is not perfectly source-blind.
import type { LitWork } from "../types.ts";
import type { Meter, PlayerCard, ScoutId, ScoutOut } from "./types.ts";

export interface ScoutDef {
  id: ScoutId;
  name: string;
  ask: string; // the one question the scout asks, shown on screen
  meterName: string; // what the meter measures
  lens: string;
  anchors: Record<Meter, string>;
}

export const SCOUTS: ScoutDef[] = [
  {
    id: "methodologist",
    name: "The Methodologist",
    ask: "Can you actually show cause and effect?",
    meterName: "cause and effect",
    lens: "identification. Does the design separate the effect from everything else that changes at the same time (a comparison group, a rule change, a natural experiment, a clear prediction to test), or would it only show a correlation?",
    anchors: {
      low: "only a description or a correlation; no comparison that rules out other explanations",
      medium: "a comparison exists but an obvious alternative explanation is still open",
      high: "a credible design (a control group, a natural experiment or a sharp theoretical prediction) that rules out the main alternatives",
    },
  },
  {
    id: "dataScout",
    name: "The Data Scout",
    ask: "Can you get the data in your time?",
    meterName: "data in time",
    lens: "feasibility. Given the researcher's weeks and the data they can reach, can the data be obtained legally and cleanly, with enough events to answer the question? Rare outcomes starve a test.",
    anchors: {
      low: "the data does not exist, needs permissions that take months, or the outcome is too rare to test in time",
      medium: "possible but tight: some hand collection or a permission is needed",
      high: "the data is public or already in hand, with plenty of events",
    },
  },
  {
    id: "coach",
    name: "The Coach",
    ask: "Would a coach or federation change a decision?",
    meterName: "changes a decision",
    lens: "usefulness. Would a coach, a club or a federation decide anything differently because of the answer? Name the decision.",
    anchors: {
      low: "interesting, but nobody picks a team, sets a rule or spends money differently",
      medium: "it informs a decision, but only indirectly or for a few people",
      high: "a coach or federation would change a specific decision straight away",
    },
  },
  {
    id: "reviewer2",
    name: "Reviewer 2",
    ask: "Has this been done?",
    meterName: "not done before",
    lens: "novelty against the literature. You are shown the closest works a search of six literature databases (OpenAlex, Semantic Scholar, Crossref, arXiv, Europe PMC, SportRxiv) returned. Judge how much of this question they already answer. Use only those works; do not name any other paper.",
    anchors: {
      low: "the closest works already answer this question in a similar setting",
      medium: "the topic is studied, but this setting, outcome or design is a real step away",
      high: "nothing returned comes close to this question",
    },
  },
];

export const scoutById = (id: ScoutId) => SCOUTS.find((s) => s.id === id)!;

/** The only facts about the researcher a scout sees: time, data access and methods. */
export function scoutContext(p: PlayerCard): string {
  const data = p.data.length ? p.data.map((d) => ({ none: "no data yet", video: "video they can watch and code", public: "public stats", club: "club access" })[d]).join(", ") : "not given";
  return [`Time: ${p.weeks} weeks`, `Data they can get: ${data}`, `Methods they know: ${p.methods || "not given"}`].join("\n");
}

/** My whole player card in plain lines: the brief every generator shares (scouts see only scoutContext). Pure, so the screens use it too. */
export function playerText(p: PlayerCard): string {
  const data = p.data.length ? p.data.map((d) => ({ none: "no data yet", video: "video I can watch and code", public: "public stats", club: "club access" })[d]).join(", ") : "not given";
  return [
    `Sport and role: ${p.sport || "(not given)"}`,
    `Where I play: ${p.place || "(not given)"}`,
    `Data I can get: ${data}`,
    `Methods I know: ${p.methods || "(not given)"}`,
    `One thing that bugs me about the sport: ${p.bug || "(not given)"}`,
    `Time I have: ${p.weeks} weeks`,
  ].join("\n");
}

/** What a scout is told about the idea: title, question and method, in the same format for every idea. */
export function blindIdea(i: { title: string; question: string; method?: string }): string {
  return `Title: ${i.title}\nQuestion: ${i.question}\nMethod: ${i.method?.trim() || "not stated"}`;
}

export function worksText(works: LitWork[]): string {
  if (!works.length) return "The literature search returned no works for this question.";
  return works.map((w, k) => `${k + 1}. ${w.title} (${w.year ?? "n.d."})${w.venue ? `, ${w.venue}` : ""}${w.source ? ` [via ${w.source}]` : ""}`).join("\n");
}

// ---------------------------------------------------------------- mock mode: scripted, still blind

const has = (t: string, re: RegExp) => re.test(t);
const WHERE: [RegExp, string][] = [
  [/champions league|ehf/i, "Champions League handball"],
  [/singapore.*handball|handball.*singapore|division one/i, "Singapore handball"],
  [/handball/i, "handball"],
  [/men's netball|netball/i, "netball"],
  [/wnba/i, "the WNBA"],
  [/school/i, "school sport"],
  [/amateur|hall/i, "amateur leagues"],
  [/para-?athlet|classification/i, "para-athletics"],
  [/ipl|cricket/i, "cricket"],
  [/mlb|baseball|ball-strike/i, "baseball"],
];
const where = (t: string) => WHERE.find(([re]) => re.test(t))?.[1] ?? "this sport";

/**
 * A scripted reaction from the idea's own words. `second` is the second try: where the case is genuinely
 * borderline the second try lands one step away, so the sample shows what "Unstable" means.
 */
export function mockTake(id: ScoutId, idea: { title: string; question: string; method?: string }, p: PlayerCard, second: boolean, closeness?: { meter: Meter; top?: LitWork } | null): ScoutOut | null {
  const t = `${idea.title}. ${idea.question}${idea.method?.trim() ? ` ${idea.method}` : ""}`;
  const w = where(t);
  if (id === "methodologist") {
    if (has(t, /did not change|kept the old rule|before and after/i))
      return { meter: "high", line: `A league that kept the old rule is a real control group; it works if both leagues moved in step before the change.` };
    if (has(t, /synthetic|twin/i))
      return { meter: "high", line: `A synthetic twin gives a counterfactual for ${w}, provided the twin tracks it closely before the change.` };
    if (has(t, /than in the rest|minutes before|minutes after/i))
      return { meter: "high", line: "Comparing the same teams before and after the moment is a clean within-match test, if nothing else shifts at that point." };
    if (has(t, /kept their|without a new|without a timeout|similar attacks/i))
      return second
        ? { meter: "low", line: "Teams choose when this happens, so the comparison group differs for reasons you cannot see." }
        : { meter: "medium", line: `There is a comparison group, but ${w} teams choose when this happens, so selection could explain the gap.` };
    if (has(t, /event study|placebo|compared? (with|through|against)|than (similar|those|teams|arenas|athletes)/i))
      return { meter: "medium", line: `There is a comparison for ${w}, but say why the two groups would otherwise be alike.` };
    if (has(t, /game theory|mix(es|ed)? (their )?choices|predict/i))
      return { meter: "high", line: "Theory makes a sharp prediction here, so a clear yes or no is possible, not just a correlation." };
    if (has(t, /video|hand-cod|code[sd]? /i))
      return second
        ? { meter: "low", line: "Coded video on its own describes what happens; without a comparison group it shows a pattern, not a cause." }
        : { meter: "medium", line: `Coding ${w} video gives new data, but you need a comparison (before and after, or two groups) to claim cause.` };
    if (has(t, /bayes|pool|hierarchical/i)) return { meter: "medium", line: "Pooling helps with thin data, but it estimates a pattern; say what comparison makes it causal." };
    if (has(t, /interview|survey|coaches say/i)) return { meter: "low", line: "Interviews explain reasons well but cannot measure an effect size." };
    if (has(t, /\b(does|did|do)\b.*\b(change|differ|cost|predict|affect)/i))
      return { meter: "medium", line: "The question asks about an effect, but no comparison group is named yet; that is the first thing to add." };
    return { meter: "low", line: "As written this is a topic, not a test: name the outcome and what you would compare it with." };
  }
  if (id === "dataScout") {
    if (has(t, /no (goalkeeper )?data|no dataset/i)) return { meter: "low", line: "By its own words the data does not exist yet, so the whole time goes on building it." };
    if (has(t, /wnba|champions league|ehf|play-by-play|box score|attendance|match report|mlb|ipl|cricket/i))
      return { meter: "high", line: `Match records for ${w} are public, so ${p.weeks} weeks is enough to collect and clean them.` };
    if (has(t, /video|7-metre|goalkeeper|hand-cod/i)) {
      if (!p.data.includes("video")) return { meter: "low", line: "This needs match video and your player card says you cannot get it yet." };
      if (p.weeks >= 12) return { meter: "high", line: `Twelve weeks is enough to hand-code a season of ${w} video.` };
      return second
        ? { meter: "low", line: `Each event takes minutes to code; in ${p.weeks} weeks you may not reach enough of them.` }
        : { meter: "medium", line: `Possible in ${p.weeks} weeks if you can code about 30 events a match; check how many matches are filmed.` };
    }
    if (has(t, /school|amateur|netball|registration|survey|interview|federation|classification|drop-?out/i))
      return p.weeks >= 12
        ? { meter: "medium", line: `This needs records from ${w} organisers; ask in week one and twelve weeks is workable.` }
        : { meter: "low", line: `This needs permission from ${w} organisers, which can take longer than ${p.weeks} weeks.` };
    return { meter: "medium", line: "The data is probably out there, but say exactly which source you would use." };
  }
  if (id === "coach") {
    if (has(t, /who (really )?decides|selection|timeout|start|substitut|goalkeeper|tactic|pressure|suspension|7-metre|commit/i))
      return { meter: "high", line: `A ${w} coach would change what they train or call on match day if this came back clear.` };
    if (has(t, /schedul|fixture|drop-?out|leave|left out|missing|participation|pipeline|picked|classification|registration|rule/i))
      return { meter: "medium", line: `A federation could change a rule or a schedule, but no coach picks a team differently.` };
    return { meter: "low", line: "Interesting for fans and marketers; I can't see a team decision that changes." };
  }
  // reviewer2
  if (!closeness) return null;
  if (!closeness.top) return { meter: "high", line: "The search returned nothing for this question; try a broader search before calling it new." };
  const ref = `"${closeness.top.title}" (${closeness.top.year ?? "n.d."})`;
  const yr = closeness.top.year ?? "n.d.";
  void ref;
  if (closeness.meter === "low") return { meter: "low", line: `The closest work found (${yr}) looks very close to this. Read it first and say exactly what you add.` };
  if (closeness.meter === "medium") return { meter: "medium", line: `The closest work found (${yr}) is on the same topic, but not this question in ${w}.` };
  return { meter: "high", line: `Even the closest work found (${yr}) is a long way from this question.` };
}
