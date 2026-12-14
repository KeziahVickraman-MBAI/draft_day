// The deck (Round 2): a scripted sample deck for mock mode, the combination logic shared by mock and
// live modes, and the mock composer that turns a combination into an idea card.
import { HUMAN_IDEAS, MOCK_BASELINE_RUNS } from "../../config/seed.ts";
import type { CardType, DeckCard, DeckOut, Hand, IdeasOut } from "./types.ts";
import { SCRIPTED, type ScriptedIdea } from "./scripted.ts";

type Raw = Omit<DeckCard, "id" | "type">;

const QUESTIONS: Raw[] = [
  { title: "Who decides", text: "Who really makes the call, and on what?", reach: 0, phrase: "Who really decides {moment} in {setting}" },
  { title: "What's hidden", text: "A pattern nobody has measured yet.", reach: 1, phrase: "What hidden pattern drives {outcome} in {setting}" },
  { title: "What changes", text: "Before and after a rule or format change.", reach: 0, phrase: "How did {outcome} in {setting} change after the last rule change" },
  { title: "Who's left out", text: "The people the numbers never count.", reach: 2, phrase: "Who gets left out of {outcome} in {setting}" },
  { title: "Under pressure", text: "Does the big moment change behaviour?", reach: 1, phrase: "Does pressure change {moment} in {setting}" },
  { title: "What it costs", text: "The price nobody puts on the table.", reach: 2, phrase: "What does {moment} really cost a team in {setting}" },
];

const SETTINGS: Raw[] = [
  { title: "Singapore handball", text: "Division One, small federation, few stats.", reach: 0, phrase: "Singapore's Division One handball", moment: "the goalkeeper's move on a 7-metre throw", outcome: "save rates", short: "Singapore handball" },
  { title: "Champions League handball", text: "Europe's top club handball.", reach: 0, phrase: "the EHF Champions League", moment: "the timeout call in the last five minutes", outcome: "comebacks", short: "Champions League handball" },
  { title: "Men's netball", text: "The men's game is the minority one.", reach: 1, phrase: "men's netball in Singapore and Australia", moment: "selection for the national squad", outcome: "the share of boys still playing after school", short: "men's netball" },
  { title: "The WNBA", text: "A league in a growth spurt.", reach: 1, phrase: "the WNBA", moment: "a star's arrival at a club", outcome: "attendance at away games", short: "the WNBA" },
  { title: "School sport", text: "Singapore's National School Games.", reach: 2, phrase: "Singapore school sport", moment: "the coach's choice of who starts", outcome: "the share of pupils still playing at 18", short: "school sport" },
  { title: "Amateur leagues", text: "Teams sharing school halls at night.", reach: 2, phrase: "amateur leagues that share school halls", moment: "the fixture schedule", outcome: "mid-season drop-out", short: "amateur leagues" },
  { title: "Para-athletics", text: "Classification decides who you race.", reach: 3, phrase: "para-athletics classification", moment: "the classification panel's decision", outcome: "medal chances", short: "para-athletics" },
];

const METHODS: Raw[] = [
  { title: "Hand-coded video", text: "Turn broadcast video into a small new dataset.", reach: 1, phrase: "measured by hand-coding broadcast video into a small new dataset" },
  { title: "Before and after", text: "Difference-in-differences against a league that didn't change.", reach: 0, phrase: "tested by comparing before and after against a league that did not change" },
  { title: "Synthetic twin", text: "Synthetic control built from similar leagues.", reach: 1, phrase: "tested against a synthetic twin built from similar leagues" },
  { title: "Event study", text: "What happens around one key date.", reach: 1, phrase: "measured with an event study around the key date" },
  { title: "Pool small samples", text: "Bayesian hierarchical model for thin data.", reach: 2, phrase: "estimated by pooling small samples in a Bayesian hierarchical model" },
  { title: "Game theory test", text: "Do players mix their choices as theory predicts?", reach: 2, phrase: "tested against what game theory predicts players should do" },
  { title: "Ask the coaches", text: "Interviews, coded into data.", reach: 2, phrase: "built from coded interviews with coaches" },
];

const WILDCARDS: Raw[] = [
  { title: "Finance", text: "Portfolio theory: spread the risk.", reach: 1, phrase: "portfolio theory from finance", short: "finance", moment: "an investor spreading risk across a portfolio" },
  { title: "Behavioural economics", text: "Nudges and default choices.", reach: 1, phrase: "nudges from behavioural economics", short: "behavioural economics", moment: "a default option that quietly steers a choice" },
  { title: "Emergency medicine", text: "Triage: who gets seen first.", reach: 2, phrase: "triage rules from emergency medicine", short: "emergency medicine", moment: "a triage nurse deciding who is seen first" },
  { title: "Epidemiology", text: "How things spread through contacts.", reach: 2, phrase: "contact-tracing models from epidemiology", short: "epidemiology", moment: "an outbreak passing from contact to contact" },
  { title: "Intelligence analysis", text: "Signal detection: noise or a real threat?", reach: 3, phrase: "signal-detection methods from intelligence analysis", short: "intelligence analysis", moment: "an intelligence analyst telling a real threat from noise" },
  { title: "Ecology", text: "Predators, prey and who survives.", reach: 3, phrase: "predator–prey models from ecology", short: "ecology", moment: "a predator learning where its prey hides" },
  { title: "Air traffic control", text: "How much one person can watch at once.", reach: 3, phrase: "workload limits from air traffic control", short: "air traffic control", moment: "an air traffic controller with too many planes on screen" },
];

const RAW: Record<CardType, Raw[]> = { question: QUESTIONS, setting: SETTINGS, method: METHODS, wildcard: WILDCARDS };

/** The scripted sample deck. Ids are stable within a deal so idea cards can point at them. */
export function mockDeck(deal: number): DeckOut {
  const pick = (t: CardType) => RAW[t].map(({ title, text, reach }) => ({ title, text, reach }));
  void deal;
  return { question: pick("question"), setting: pick("setting"), method: pick("method"), wildcard: pick("wildcard") };
}

/** Turn deck output (mock or model) into cards with ids. Mock composition fields come from the script when titles match. */
export function toDeck(out: DeckOut, deal: number): DeckCard[] {
  const cards: DeckCard[] = [];
  for (const type of ["question", "setting", "method", "wildcard"] as CardType[]) {
    out[type].slice(0, 8).forEach((c, i) => {
      const script = RAW[type].find((r) => r.title === c.title);
      cards.push({
        ...(script ?? {}),
        id: `${type[0]}${deal}-${i + 1}`,
        type,
        title: c.title.slice(0, 40),
        text: c.text.slice(0, 120),
        reach: Math.max(0, Math.min(3, Math.round(c.reach))) as DeckCard["reach"],
      });
    });
  }
  return cards;
}

export function firstHand(deck: DeckCard[]): Hand {
  const first = (t: CardType) => deck.find((c) => c.type === t)!.id;
  return { question: first("question"), setting: first("setting"), method: first("method"), wildcard: null };
}

/**
 * Which cards a level may use. The setting is never filtered by level: it stays mine unless I swap it.
 * Go stranger reaches further through the wildcard (reach ≥ level). Back to sensible keeps to the home
 * setting, a method I know (reach ≤ 1) and no wildcard: closer to the feasible.
 */
export function eligible(deck: DeckCard[], type: CardType, level: number): DeckCard[] {
  const all = deck.filter((c) => c.type === type);
  let out = all;
  if (level >= 1 && type === "wildcard") out = all.filter((c) => c.reach >= level);
  if (level <= -1 && type === "setting") out = all.filter((c) => c.reach === 0);
  if (level <= -1 && type === "method") out = all.filter((c) => c.reach <= 1);
  return out.length ? out : all;
}

export interface Combo {
  question: DeckCard;
  setting: DeckCard;
  method: DeckCard;
  wildcard: DeckCard | null;
  script?: ScriptedIdea; // mock mode: the hand-written idea for exactly these cards
}

/**
 * The combinations for one deal of idea cards. Locked cards stay in every combination; the others rotate
 * through the deck at different speeds so the ideas differ. The first combination is the hand as it is.
 */
export function combos(deck: DeckCard[], hand: Hand, locked: CardType[], level: number, n = 6, batch = 0): Combo[] {
  const byId = (id: string | null) => (id ? deck.find((c) => c.id === id) ?? null : null);
  const useWild = level >= 1 || (level === 0 && hand.wildcard !== null);
  const pools = {} as Record<CardType, (DeckCard | null)[]>;
  for (const type of ["question", "setting", "method", "wildcard"] as CardType[]) {
    const current = byId(hand[type]);
    if (locked.includes(type) && current) pools[type] = [current];
    else if (type === "wildcard" && !useWild) pools[type] = [null];
    else pools[type] = eligible(deck, type, level);
  }
  // every combination, in a fixed shuffled order (seeded by the deal number)
  const all: Combo[] = [];
  for (const q of pools.question) for (const s of pools.setting) for (const m of pools.method) for (const w of pools.wildcard) all.push({ question: q!, setting: s!, method: m!, wildcard: w });
  let seed = 7 + batch * 7919;
  const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  const out: Combo[] = [];
  // a normal deal starts with the hand exactly as I set it
  if (level === 0) {
    const h = { question: byId(hand.question)!, setting: byId(hand.setting)!, method: byId(hand.method)!, wildcard: useWild ? byId(hand.wildcard) : null };
    if (h.question && h.setting && h.method) out.push(h);
  }
  // then greedily add the combination that reuses the fewest cards already dealt, so the ideas differ
  const sig = (c: Combo) => comboIds(c).join("|");
  const used = new Map<string, number>();
  const note = (c: Combo) => comboIds(c).forEach((id) => used.set(id, (used.get(id) ?? 0) + 1));
  out.forEach(note);
  const taken = new Set(out.map(sig));
  while (out.length < n) {
    let best: Combo | null = null;
    let bestScore = Infinity;
    for (const c of all) {
      if (taken.has(sig(c))) continue;
      const score = comboIds(c).reduce((a, id) => a + (used.get(id) ?? 0), 0);
      if (score < bestScore) {
        best = c;
        bestScore = score;
        if (score === 0) break;
      }
    }
    if (!best) break;
    out.push(best);
    taken.add(sig(best));
    note(best);
  }
  return out;
}

/**
 * Mock mode: deal from the hand-written library. An entry qualifies if it uses every locked card and fits
 * the level (same rules as eligible()) and has not been dealt before. When none is left, the deal is
 * smaller (or empty): the sample deck is finite, as v1's was.
 */
export function mockCombos(deck: DeckCard[], hand: Hand, locked: CardType[], level: number, n: number, dealtKeys: string[]): Combo[] {
  const byTitle = (type: CardType, title: string | null) => (title ? deck.find((c) => c.type === type && c.title === title) ?? null : null);
  const byId = (id: string | null) => (id ? deck.find((c) => c.id === id) ?? null : null);
  const useWild = level >= 1 || (level === 0 && hand.wildcard !== null);
  const fits = (e: ScriptedIdea): Combo | null => {
    const c: Combo = {
      question: byTitle("question", e.cards.question)!,
      setting: byTitle("setting", e.cards.setting)!,
      method: byTitle("method", e.cards.method)!,
      wildcard: byTitle("wildcard", e.cards.wildcard),
      script: e,
    };
    if (!c.question || !c.setting || !c.method || (e.cards.wildcard && !c.wildcard)) return null;
    if (useWild !== Boolean(c.wildcard)) return null;
    for (const t of locked) if ((c[t]?.id ?? null) !== hand[t]) return null;
    for (const t of ["setting", "method", "wildcard"] as CardType[]) if (c[t] && !eligible(deck, t, level).includes(c[t]!)) return null;
    return c;
  };
  const ok = SCRIPTED.map(fits).filter((c): c is Combo => c !== null);
  const isHand = (c: Combo) => c.question.id === hand.question && c.setting.id === hand.setting && c.method.id === hand.method && (c.wildcard?.id ?? null) === (useWild ? hand.wildcard : null);
  const fresh = ok.filter((c) => !dealtKeys.includes(c.script!.key));
  // never re-deal a sample idea that is already on the pitch. Prefer variety: a normal deal leans away from
  // home (keeping home ideas for Back to sensible); a stranger deal prefers the wildcard whose reach matches the level.
  const rank = (c: Combo) => (level >= 1 ? Math.abs((c.wildcard?.reach ?? 0) - level) : level === 0 ? (c.setting.reach === 0 ? 1 : 0) : 0);
  let rest = fresh.filter((c) => !isHand(c)).sort((a, b) => rank(a) - rank(b));
  if (level >= 1 && rest.length) rest = rest.filter((c) => rank(c) === rank(rest[0]));
  const handFirst = fresh.filter(isHand);
  // a normal deal always starts with the hand exactly as I set it; if nobody wrote that one, compose it
  if (level === 0 && !handFirst.length && !ok.some(isHand)) {
    const h = { question: byId(hand.question)!, setting: byId(hand.setting)!, method: byId(hand.method)!, wildcard: useWild ? byId(hand.wildcard) : null };
    if (h.question && h.setting && h.method) handFirst.push(h);
  }
  return [...handFirst, ...rest].slice(0, n);
}

export const comboIds = (c: Combo) => [c.question.id, c.setting.id, c.method.id, ...(c.wildcard ? [c.wildcard.id] : [])];
export const comboTitles = (c: Combo) => [c.question.title, c.setting.title, c.method.title, ...(c.wildcard ? [c.wildcard.title] : [])];

/** Combination as text for the idea prompt. */
export function comboText(c: Combo, k: number): string {
  const line = (d: DeckCard) => `${d.title}: ${d.text}`;
  return [
    `Combination ${k}:`,
    `- Question card: ${line(c.question)}`,
    `- Setting card: ${line(c.setting)}`,
    `- Method card: ${line(c.method)}`,
    c.wildcard ? `- Wildcard (borrow from this field): ${line(c.wildcard)}` : `- No wildcard`,
  ].join("\n");
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Mock composer: writes an idea card from its cards with no model, so mock mode is still a real research question. */
export function mockIdeas(list: Combo[], level = 0): IdeasOut {
  return {
    ideas: list.map((c, k) => {
      if (c.script) return { combo: k + 1, title: c.script.title, question: c.script.question, whyNew: c.script.whyNew };
      const s0 = c.setting;
      if (c.wildcard?.moment && level >= 2) {
        // reframe: the question itself is asked through the wildcard (as the live prompt asks at levels 2–3)
        const target = s0.moment ?? "the key decision";
        return {
          combo: k + 1,
          title: `${cap(s0.short ?? s0.title)} as ${c.wildcard.short ?? c.wildcard.title}`,
          question: `If ${target} in ${s0.phrase ?? s0.title} works like ${c.wildcard.moment}, does ${c.question.title.toLowerCase() === "who decides" ? "the decision-maker" : "the pattern"} behave the way ${c.wildcard.short ?? c.wildcard.title} predicts, ${c.method.phrase ?? "on the evidence"}?`,
          whyNew: `Nobody has looked at ${s0.short ?? s0.title} through ${c.wildcard.moment}; the obvious paper would just model ${s0.outcome ?? "results"}.`,
        };
      }
      const s = c.setting;
      const ask = (c.question.phrase ?? `${c.question.title}: {setting}`)
        .replace("{moment}", s.moment ?? "the key decision")
        .replace("{outcome}", s.outcome ?? "results")
        .replace("{setting}", s.phrase ?? s.title);
      const method = c.method.phrase ?? `tested with ${c.method.title.toLowerCase()}`;
      const wild = c.wildcard ? `, borrowing ${c.wildcard.phrase ?? c.wildcard.title}` : "";
      const whyNew = c.wildcard
        ? `Sports analytics has not used ${c.wildcard.phrase ?? c.wildcard.title} on ${s.short ?? s.title}; most papers stick to football, the NBA, tennis and F1.`
        : s.reach >= 1
          ? `${cap(s.short ?? s.title)} is rarely studied; most papers look at football, the NBA, tennis or F1.`
          : `A known setting, but "${c.question.title.toLowerCase()}" is a new angle on ${s.short ?? s.title}.`;
      return {
        combo: k + 1,
        title: `${c.question.title}: ${s.short ?? s.title}${c.wildcard ? ` × ${c.wildcard.short ?? c.wildcard.title}` : ""}`,
        question: `${ask}, ${method}${wild}?`,
        whyNew,
      };
    }),
  };
}

/** My essay ideas H1–H7, copied unchanged from the report seed. Nothing here is generated. */
export const ESSAY_IDEAS = HUMAN_IDEAS.slice(0, 7);
export { MOCK_BASELINE_RUNS };
