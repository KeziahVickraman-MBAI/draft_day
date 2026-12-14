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

// Settings and methods also carry the plain-words notes the sample reference sheet uses (Round 5).
// They describe kinds of data, never a named paper.
const SETTINGS: Raw[] = [
  { title: "Singapore handball", text: "Division One, small federation, few stats.", reach: 0, phrase: "Singapore's Division One handball", moment: "the goalkeeper's move on a 7-metre throw", outcome: "save rates", short: "Singapore handball",
    obvious: "a shot-success model built from player-tracking data, which Singapore does not have",
    data: ["Match video, if clubs or the federation film their games (ask in week one)", "Published fixtures and final scores"],
    collect: "Throw-by-throw coding from video: who moved first, which side, save or goal." },
  { title: "Champions League handball", text: "Europe's top club handball.", reach: 0, phrase: "the EHF Champions League", moment: "the timeout call in the last five minutes", outcome: "comebacks", short: "Champions League handball",
    obvious: "a win-probability model for top European club handball",
    data: ["Broadcast video of Champions League matches", "Official match reports with goals, 7-metre throws, suspensions and timeouts by minute"],
    collect: "The moments match reports leave out, coded from video." },
  { title: "Men's netball", text: "The men's game is the minority one.", reach: 1, phrase: "men's netball in Singapore and Australia", moment: "selection for the national squad", outcome: "the share of boys still playing after school", short: "men's netball",
    obvious: "a study of the women's elite game, where nearly all netball research sits",
    data: ["Results and squads from men's and mixed competitions, where published", "Registration numbers, if the national body will share them"],
    collect: "Player numbers by age and school, from clubs or a short survey." },
  { title: "The WNBA", text: "A league in a growth spurt.", reach: 1, phrase: "the WNBA", moment: "a star's arrival at a club", outcome: "attendance at away games", short: "the WNBA",
    obvious: "a ticket-demand model for the NBA",
    data: ["Public play-by-play and box scores", "Reported attendance for each game"],
    collect: "The dates of star arrivals and absences, game by game." },
  { title: "School sport", text: "Singapore's National School Games.", reach: 2, phrase: "Singapore school sport", moment: "the coach's choice of who starts", outcome: "the share of pupils still playing at 18", short: "school sport",
    obvious: "a talent-identification study of elite academies",
    data: ["Published National School Games results", "Participation figures, if schools or the ministry will share them"],
    collect: "Who started and who played, from team sheets or coach records." },
  { title: "Amateur leagues", text: "Teams sharing school halls at night.", reach: 2, phrase: "amateur leagues that share school halls", moment: "the fixture schedule", outcome: "mid-season drop-out", short: "amateur leagues",
    obvious: "fixture optimisation for a professional league",
    data: ["League fixture lists and results", "Hall booking calendars, if the operators share them"],
    collect: "Forfeits and team drop-outs by week, from the league organisers." },
  { title: "Para-athletics", text: "Classification decides who you race.", reach: 3, phrase: "para-athletics classification", moment: "the classification panel's decision", outcome: "medal chances", short: "para-athletics",
    obvious: "a performance-prediction model for able-bodied athletes",
    data: ["Published results with each athlete's class", "Reclassification records, where they are published"],
    collect: "A timeline of each athlete's classification decisions." },
];

const METHODS: Raw[] = [
  { title: "Hand-coded video", text: "Turn broadcast video into a small new dataset.", reach: 1, phrase: "measured by hand-coding broadcast video into a small new dataset",
    how: "You build the dataset yourself: watch each event and record a few variables with a fixed codebook. On its own this shows patterns, not cause and effect; add a comparison (before and after, or two groups) to say more.",
    risk: "Too few events coded in time, or coding that someone else would do differently.",
    riskTest: "Code one full match in week one and time it, then have a second person code 20 of the same events and check you agree." },
  { title: "Before and after", text: "Difference-in-differences against a league that didn't change.", reach: 0, phrase: "tested by comparing before and after against a league that did not change",
    how: "Compare how much the league that changed the rule moved with how much a similar league that kept the old rule moved over the same seasons. The difference between the two changes is the effect.",
    risk: "The two leagues were already drifting apart before the rule change.",
    riskTest: "In week one, plot both leagues for the three seasons before the change. If the lines are not roughly parallel, find another comparison league." },
  { title: "Synthetic twin", text: "Synthetic control built from similar leagues.", reach: 1, phrase: "tested against a synthetic twin built from similar leagues",
    how: "Build a twin of the league as a weighted blend of leagues that never changed, matched on the seasons before. The gap between the league and its twin afterwards is the effect.",
    risk: "No blend of the other leagues tracks this one before the change.",
    riskTest: "Fit the twin on the seasons before the change only, and check the fit before looking at anything after it." },
  { title: "Event study", text: "What happens around one key date.", reach: 1, phrase: "measured with an event study around the key date",
    how: "Line up every time the event happens and compare the minutes or games just after with just before. Many events give a clean average effect.",
    risk: "Teams choose when the event happens, so before and after can differ for other reasons.",
    riskTest: "Run a placebo: pick random moments that are not events and check they show no effect." },
  { title: "Pool small samples", text: "Bayesian hierarchical model for thin data.", reach: 2, phrase: "estimated by pooling small samples in a Bayesian hierarchical model",
    how: "Each team or player has too few events alone, so a hierarchical model lets small groups borrow strength from the whole league while keeping their differences.",
    risk: "With data this thin, the answer can depend on your starting assumptions (the prior).",
    riskTest: "Fit the model with two different priors on the first batch of data. If the answer flips, collect more before going further." },
  { title: "Game theory test", text: "Do players mix their choices as theory predicts?", reach: 2, phrase: "tested against what game theory predicts players should do",
    how: "Game theory says that if both sides mix their choices well, every option should succeed equally often, and choices should not be predictable from the last one. Test both.",
    risk: "Too few events per player to compare success rates.",
    riskTest: "Count events per player in the first matches you code. If most have fewer than 20, pool by team or position." },
  { title: "Ask the coaches", text: "Interviews, coded into data.", reach: 2, phrase: "built from coded interviews with coaches",
    how: "Structured interviews, coded into themes with a fixed codebook and compared across clubs or levels. It finds reasons and mechanisms, not effect sizes.",
    risk: "Coaches tell you what sounds right rather than what they do.",
    riskTest: "Pair each interview with one match of video and compare what the coach said with what happened." },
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
  // With question, setting and method all locked there is only one combination left. Rather than deal a
  // single card, vary the wildcard: the hand as it is first, then the same three cards through each field.
  const coreLocked = (["question", "setting", "method"] as CardType[]).every((t) => locked.includes(t));
  if (coreLocked && !locked.includes("wildcard") && level >= 0) {
    const wild = eligible(deck, "wildcard", Math.max(level, 0));
    pools.wildcard = [...(useWild ? [] : [null]), ...wild];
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
 * the level (same rules as eligible()) and has not been dealt before. When the library runs out, the deal
 * is topped up by the composer, so a sample deal always has six cards.
 */
export function mockCombos(deck: DeckCard[], hand: Hand, locked: CardType[], level: number, n: number, dealtKeys: string[], dealtSigs: string[] = [], batch = 0): Combo[] {
  const scripted = scriptedCombos(deck, hand, locked, level, n, dealtKeys);
  if (scripted.length >= n) return scripted;
  // The hand-written library is finite. Top up from the same combinations live mode uses, written by the
  // composer, so a deal is never short (only a combination already on the pitch is skipped).
  const sig = (c: Combo) => comboIds(c).join("|");
  const taken = new Set([...dealtSigs, ...scripted.map(sig)]);
  const extra = combos(deck, hand, locked, level, n * 4, batch).filter((c) => !taken.has(sig(c)));
  return [...scripted, ...extra].slice(0, n);
}

function scriptedCombos(deck: DeckCard[], hand: Hand, locked: CardType[], level: number, n: number, dealtKeys: string[]): Combo[] {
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

/** One research question per question card, asked of a setting. Each reads as a full sentence on its own. */
const ASK: Record<string, (s: DeckCard) => string> = {
  "Who decides": (s) => `In ${s.phrase}, who really decides ${s.moment}, and what happens to ${s.outcome} when that person changes`,
  "What's hidden": (s) => `Is there a pattern in ${s.moment} in ${s.phrase} that the usual statistics miss, and does it predict ${s.outcome}`,
  "What changes": (s) => `How did ${s.outcome} in ${s.phrase} change after the most recent rule or format change`,
  "Who's left out": (s) => `Who is missing from the figures on ${s.outcome} in ${s.phrase}, and how would the picture change if they were counted`,
  "Under pressure": (s) => `Does ${s.moment} in ${s.phrase} change when the score is close near the end`,
  "What it costs": (s) => `What does ${s.moment} really cost in ${s.phrase}, counted in ${s.outcome}`,
};
const ANGLE: Record<string, string> = {
  "Who decides": "who actually makes the call",
  "What's hidden": "what the usual statistics miss",
  "What changes": "what a rule change did",
  "Who's left out": "who the figures leave out",
  "Under pressure": "whether pressure changes behaviour",
  "What it costs": "what the moment really costs",
};

/** Mock composer: writes an idea card from its cards with no model, so mock mode is still a real research question. */
export function mockIdeas(list: Combo[], level = 0): IdeasOut {
  return { ideas: list.map((c, k) => ({ combo: k + 1, ...composeIdea(c, level) })) };
}

export function composeIdea(c: Combo, level = 0): { title: string; question: string; whyNew: string } {
  if (c.script) return { title: c.script.title, question: c.script.question, whyNew: c.script.whyNew };
  const s = { ...c.setting, phrase: c.setting.phrase ?? c.setting.title, moment: c.setting.moment ?? "the key decision", outcome: c.setting.outcome ?? "results" };
  const short = s.short ?? s.title;
  const w = c.wildcard;
  const method = c.method.phrase ?? `tested with ${c.method.title.toLowerCase()}`;
  const obvious = s.obvious ? `The obvious paper would be ${s.obvious}` : `The obvious paper on ${short} would model results`;
  if (w?.moment && level >= 2) {
    // reframe: the question itself is asked through the wildcard (as the live prompt asks at levels 2–3)
    return {
      title: `${cap(short)} as ${w.short ?? w.title}`,
      question: `If ${s.moment} in ${s.phrase} works like ${w.moment}, does it follow the rules ${w.short ?? w.title} would predict, ${method}?`,
      whyNew: `${obvious}; this one borrows a model from ${w.short ?? w.title} that sports analytics has not used here.`,
    };
  }
  const core = (ASK[c.question.title] ?? ((x: DeckCard) => `${c.question.title}: what can we learn about ${x.moment} in ${x.phrase}`))(s);
  const lens = w ? `, using ${w.phrase ?? w.title} as the lens` : "";
  return {
    title: `${c.question.title}: ${short}${w ? ` × ${w.short ?? w.title}` : ""}`,
    question: `${core}, ${method}${lens}?`,
    whyNew: `${obvious}; this one asks ${ANGLE[c.question.title] ?? c.question.title.toLowerCase()}${w ? `, borrowing from ${w.short ?? w.title}` : ""}.`,
  };
}

/** My essay ideas H1–H7, copied unchanged from the report seed. Nothing here is generated. */
export const ESSAY_IDEAS = HUMAN_IDEAS.slice(0, 7);
export { MOCK_BASELINE_RUNS };

// ---------------------------------------------------------------- Round 4–5 helpers (mock mode)

const CARD_ORDER: CardType[] = ["question", "setting", "method", "wildcard"];

/** A sample-deck card looked up by title (ids are made up; only the text and notes matter here). */
export function rawCard(type: CardType, title: string): DeckCard | null {
  const r = RAW[type].find((x) => x.title === title);
  return r ? { ...r, id: `${type[0]}-${title}`, type } : null;
}

/** The sample-deck cards an idea was built from, by title. Live decks have their own titles, so this may be empty. */
export function cardsOf(titles: string[]): Partial<Record<CardType, DeckCard>> {
  const out: Partial<Record<CardType, DeckCard>> = {};
  for (const t of titles) for (const type of CARD_ORDER) if (!out[type]) {
    const c = rawCard(type, t);
    if (c) out[type] = c;
  }
  return out;
}

const SETTING_WORDS: [RegExp, string][] = [
  [/champions league|ehf/i, "Champions League handball"],
  [/handball|goalkeeper|7-metre/i, "Singapore handball"],
  [/netball/i, "Men's netball"],
  [/wnba|women's basketball/i, "The WNBA"],
  [/school|pipeline/i, "School sport"],
  [/amateur|schedul|fixture|hall/i, "Amateur leagues"],
  [/para-?athlet|classification/i, "Para-athletics"],
];

/** For an idea of mine (no cards): the sample setting its words point to, if any. */
export function settingFor(text: string): DeckCard | null {
  const hit = SETTING_WORDS.find(([re]) => re.test(text));
  return hit ? rawCard("setting", hit[1]) : null;
}

/** Mock combo: keep one card's setting and question, take the other's method and wildcard. */
export function mergeIdea(a: { title: string; question: string; builtFromTitles: string[] }, b: { title: string; question: string; builtFromTitles: string[] }, level = 0): { title: string; question: string; whyNew: string } {
  const A = cardsOf(a.builtFromTitles);
  const B = cardsOf(b.builtFromTitles);
  const setting = A.setting ?? settingFor(`${a.title} ${a.question}`) ?? B.setting ?? settingFor(`${b.title} ${b.question}`) ?? rawCard("setting", SETTINGS[0].title)!;
  const method = B.method ?? A.method ?? rawCard("method", METHODS[0].title)!;
  const wildcard = B.wildcard ?? A.wildcard ?? null;
  let question = A.question ?? B.question ?? rawCard("question", QUESTIONS[0].title)!;
  const same = (x: Partial<Record<CardType, DeckCard>>) => x.question?.title === question.title && x.setting?.title === setting.title && x.method?.title === method.title && (x.wildcard?.title ?? null) === (wildcard?.title ?? null);
  if (same(A) || same(B)) question = rawCard("question", QUESTIONS.find((q) => q.title !== question.title && q.title !== B.question?.title)!.title)!;
  const out = composeIdea({ question, setting, method, wildcard }, Math.min(level, 1));
  return { title: out.title, question: out.question, whyNew: `Keeps the setting of one card and the method of the other. ${out.whyNew}` };
}
