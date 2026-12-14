// Draft Day v2 engine: every action takes a run and returns it. Gates are enforced here, on the server.
import { embedTexts } from "../embed.ts";
import { isMock, lanes as configuredLanes, primaryLane, type Lane } from "../env.ts";
import { ask } from "../llm.ts";
import { computeNovelty as stats, ideaText, lowConfidence, needsQuestion } from "../novelty.ts";
import { loadPrompt } from "../prompts.ts";
import { BaselineOutSchema } from "../types.ts";
import { ESSAY_IDEAS, MOCK_BASELINE_RUNS, comboIds, comboText, comboTitles, combos, firstHand, mockCombos, mockDeck, mockIdeas, toDeck, type Combo } from "./deck.ts";
import { cutsFor, labelFor } from "./labels.ts";
import { DeckOutSchema, IdeasOutSchema, type IdeasOut, type CardType, type ChatEntryV2, type IdeaCard, type PlayerCard, type RunV2, type Source } from "./types.ts";
import { cosineDistance } from "../novelty.ts";
export { maxRound } from "./rounds.ts";

export class GateError extends Error {}

/** The finished example night is always scripted, whatever keys the server has. */
export const MOCK_LANE: Lane = { id: "mock", kind: "mock", model: "scripted sample data" };
export const laneFor = (run: RunV2): Lane => (run.sample ? MOCK_LANE : primaryLane());
const lanesFor = (run: RunV2): Lane[] => (run.sample ? [MOCK_LANE] : configuredLanes());

const now = () => new Date().toISOString();
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const BASELINE_RUNS = 3;
export const IDEAS_PER_DEAL = 6;
export const MAX_STRANGER = 3;
export const DRAFT_SIZE = 3;

const PREFIX: Record<Source, string> = { human: "H", "ai-plain": "A", "ai-draftday": "D" };

export function nextCode(run: RunV2, source: Source): string {
  const nums = run.ideas.filter((i) => i.source === source).map((i) => parseInt(i.code.slice(1), 10) || 0);
  return `${PREFIX[source]}${(nums.length ? Math.max(...nums) : 0) + 1}`;
}

export function logChat(run: RunV2, entry: Omit<ChatEntryV2, "context">, context: string, fellBack: boolean) {
  run.chatlog.push({ ...entry, context });
  if (fellBack && entry.note && !run.notices.includes(entry.note)) run.notices.push(entry.note);
}

export function change(run: RunV2, what: string, effect = "") {
  run.log.push({ at: now(), what, why: "", effect });
}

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

// ---------------------------------------------------------------- create

export function createRun(): RunV2 {
  const t = now();
  return {
    version: 2,
    id: uid(),
    createdAt: t,
    updatedAt: t,
    mode: isMock() ? "mock" : "live",
    lanes: configuredLanes().map((l) => l.id),
    player: { sport: "", place: "", data: [], methods: "", bug: "", weeks: 8 },
    deck: [],
    deals: 0,
    locked: [],
    level: 0,
    strangerUsed: 0,
    batches: 0,
    ideas: [],
    drafted: [],
    scouting: {},
    literature: {},
    chatlog: [],
    log: [],
    notices: [],
  };
}

// ---------------------------------------------------------------- round 1: player card

export const SAMPLE_PLAYER: PlayerCard = {
  sport: "Handball, former goalkeeper-facing shooter; also competitive netball",
  place: "Singapore, Division One; small federation",
  data: ["video", "public"],
  methods: "Difference-in-differences, synthetic control, XGBoost, R",
  bug: "Goalkeepers decide in a split second and nobody measures how, because there is no goalkeeper data.",
  weeks: 8,
};

export function updatePlayer(run: RunV2, p: Partial<PlayerCard>): RunV2 {
  if (run.player.confirmedAt) throw new GateError("Your player card is locked in. Reopen it to edit.");
  const out = { ...run.player };
  for (const k of ["sport", "place", "methods", "bug"] as const) if (typeof p[k] === "string") out[k] = (p[k] as string).slice(0, 400);
  if (Array.isArray(p.data)) out.data = p.data.filter((d) => ["none", "video", "public", "club"].includes(d));
  if (p.weeks === 4 || p.weeks === 8 || p.weeks === 12) out.weeks = p.weeks;
  run.player = out;
  return run;
}

export function confirmPlayer(run: RunV2): RunV2 {
  const p = run.player;
  const missing = [!p.sport.trim() && "sport", !p.place.trim() && "where you play", !p.data.length && "data", !p.methods.trim() && "methods", !p.bug.trim() && "what bugs you"].filter(Boolean);
  if (missing.length) throw new GateError(`Fill in ${missing.join(", ")} first.`);
  if (run.deals) change(run, "Edited my player card");
  run.player.confirmedAt = now();
  return run;
}

export function reopenPlayer(run: RunV2): RunV2 {
  run.player.confirmedAt = undefined;
  return run;
}

// ---------------------------------------------------------------- round 2: the deck

export async function dealDeck(run: RunV2): Promise<RunV2> {
  if (!run.player.confirmedAt) throw new GateError("Lock in your player card first.");
  const deal = run.deals + 1;
  const res = await ask({
    step: "2 Deck: deal",
    lane: laneFor(run),
    prompt: loadPrompt("deck", { player: playerText(run.player) }),
    schema: DeckOutSchema,
    purpose: "ideas",
    effort: "low",
    maxTokens: 4000,
    mock: () => mockDeck(deal),
  });
  logChat(run, res.entry, "player card", res.fellBack);
  run.deck = toDeck(res.data, deal);
  run.hand = firstHand(run.deck);
  run.locked = [];
  if (run.deals) change(run, `Dealt a new deck (deal ${deal})`);
  run.deals = deal;
  return run;
}

function needHand(run: RunV2) {
  if (!run.hand || !run.deck.length) throw new GateError("Deal the deck first.");
  return run.hand;
}

export function toggleLock(run: RunV2, type: CardType): RunV2 {
  const hand = needHand(run);
  if (type === "wildcard" && !hand.wildcard) throw new GateError("Play a wildcard before locking it.");
  run.locked = run.locked.includes(type) ? run.locked.filter((t) => t !== type) : [...run.locked, type];
  return run;
}

export function swapCard(run: RunV2, type: CardType): RunV2 {
  const hand = needHand(run);
  if (run.locked.includes(type)) throw new GateError("That card is locked. Unlock it to swap.");
  const pool = run.deck.filter((c) => c.type === type);
  const cur = pool.findIndex((c) => c.id === hand[type]);
  hand[type] = pool[(cur + 1) % pool.length].id;
  return run;
}

export function playWildcard(run: RunV2, on: boolean): RunV2 {
  const hand = needHand(run);
  if (!on) {
    hand.wildcard = null;
    run.locked = run.locked.filter((t) => t !== "wildcard");
  } else if (!hand.wildcard) hand.wildcard = run.deck.find((c) => c.type === "wildcard")!.id;
  return run;
}

// ---------------------------------------------------------------- "Everyone's pick": plain prompt, no context

export function hasBaseline(run: RunV2): boolean {
  return run.ideas.filter((i) => i.source === "ai-plain").length >= 2;
}

async function runBaseline(run: RunV2) {
  const lanes = lanesFor(run);
  const jobs: Promise<void>[] = [];
  for (const lane of lanes)
    for (let r = 0; r < BASELINE_RUNS; r++)
      jobs.push(
        ask({
          step: `3 Everyone's pick: plain prompt run ${r + 1} (no context)`,
          lane,
          prompt: loadPrompt("baseline"),
          schema: BaselineOutSchema,
          purpose: "ideas",
          timeoutMs: 120_000,
          mock: () => ({ ideas: MOCK_BASELINE_RUNS[r % MOCK_BASELINE_RUNS.length] }),
        }).then((res) => {
          logChat(run, res.entry, "none: plain prompt, no player card, no memory", res.fellBack);
          for (const p of res.data.ideas.slice(0, 10)) addIdea(run, { source: "ai-plain", lane: res.fellBack ? "mock" : lane.id, title: p.title, question: p.question, whyNew: "" });
        }),
      );
  // run in order so the chatlog reads naturally
  for (const j of jobs) await j;
}

export function addIdea(run: RunV2, i: Pick<IdeaCard, "source" | "lane" | "title" | "question" | "whyNew"> & Partial<IdeaCard>): IdeaCard {
  const idea: IdeaCard = { id: uid(), code: nextCode(run, i.source), builtFrom: [], builtFromTitles: [], level: 0, createdAt: now(), ...i };
  run.ideas.push(idea);
  return idea;
}

// ---------------------------------------------------------------- idea cards (Round 2 → 3)

const LEVEL_TEXT: Record<string, string> = {
  "-1": "Back to sensible: keep the ideas close to what the researcher can do in the time, with the data they have. Prefer the home setting and simple, credible designs.",
  "0": "Normal deal: push away from the obvious papers, but keep each idea doable.",
  "1": "Go stranger, level 1 of 3: take the wildcard seriously; the idea should be one most sports analysts would not think of.",
  "2": "Go stranger, level 2 of 3: reframe the question itself through the wildcard field; an unusual combination is wanted.",
  "3": "Go stranger, level 3 of 3: go as far as you can while still being a real, testable research question. Nobody in sports analytics should have asked this.",
};

export async function makeIdeas(run: RunV2): Promise<RunV2> {
  const hand = needHand(run);
  const lane: Lane = laneFor(run);
  const dealtKeys = run.ideas.map((i) => i.scriptKey).filter((k): k is string => Boolean(k));
  // never deal the same combination twice in one night
  const dealtSigs = run.ideas.filter((i) => i.source === "ai-draftday" && i.builtFrom.length).map((i) => i.builtFrom.join("|"));
  const list =
    lane.kind === "mock"
      ? mockCombos(run.deck, hand, run.locked, run.level, IDEAS_PER_DEAL, dealtKeys, dealtSigs, run.batches)
      : combos(run.deck, hand, run.locked, run.level, IDEAS_PER_DEAL * 4, run.batches)
          .filter((c) => !dealtSigs.includes(comboIds(c).join("|")))
          .slice(0, IDEAS_PER_DEAL);
  if (!list.length)
    throw new GateError(
      run.locked.length === 4
        ? "All four cards are locked and that idea is already dealt. Unlock a card to deal more."
        : "Every combination of these cards is already on the pitch. Unlock or swap a card, or deal a new deck.",
    );
  // the plain-prompt baseline (first deal only) runs alongside the idea call, so the first deal is not twice as slow
  const base = hasBaseline(run) ? null : runBaseline(run);
  const resP = ask({
    step: `2 Deck: make idea cards (${run.level < 0 ? "sensible" : run.level ? `stranger ${run.level}` : "normal"})`,
    lane,
    prompt: loadPrompt("idea", {
      player: playerText(run.player),
      level: LEVEL_TEXT[String(run.level)],
      weeks: run.player.weeks,
      data: run.player.data.join(", ") || "not given",
      combos: list.map((c, k) => comboText(c, k + 1)).join("\n\n"),
    }),
    schema: IdeasOutSchema,
    purpose: "ideas",
    mock: () => mockIdeas(list, run.level),
  });
  if (base) await base;
  const res = await resP;
  logChat(run, res.entry, `player card + ${list.length} card combinations (listed in the prompt)`, false);
  if (res.fellBack) {
    // never fill a failed live call with stitched template text: deal nothing and say so
    run.notices.push("The model call failed, so no idea cards were dealt. Try again (details in the chatlog).");
    return run;
  }
  applyIdeas(run, list, res.data, lane.id);
  await measure(run);
  return run;
}

/** Turn a model reply into idea cards. Each reply is matched to its combination by number, so the origin stays exact. */
export function applyIdeas(run: RunV2, list: Combo[], data: IdeasOut, laneId: string) {
  run.batches += 1;
  list.forEach((c, k) => {
    const out = data.ideas.find((x) => x.combo === k + 1);
    if (!out) return; // the model skipped this combination: deal fewer rather than invent one
    addIdea(run, {
      source: "ai-draftday",
      lane: laneId,
      title: out.title.slice(0, 120),
      question: out.question.slice(0, 500),
      whyNew: out.whyNew.slice(0, 300),
      builtFrom: comboIds(c),
      builtFromTitles: comboTitles(c),
      level: run.level,
      dealt: run.batches,
      ...(c.script ? { scriptKey: c.script.key } : {}),
    });
  });
}

export async function goStranger(run: RunV2): Promise<RunV2> {
  needHand(run);
  if (run.strangerUsed >= MAX_STRANGER) throw new GateError("You have gone stranger three times. Draft from what's on the pitch, or go back to sensible.");
  run.level = Math.min(MAX_STRANGER, Math.max(0, run.level) + 1);
  run.strangerUsed += 1;
  await makeIdeas(run);
  change(run, `Went stranger (level ${run.level})`, labelShift(run));
  return run;
}

export async function backToSensible(run: RunV2): Promise<RunV2> {
  needHand(run);
  run.level = -1;
  await makeIdeas(run);
  change(run, "Went back to sensible", labelShift(run));
  run.level = 0;
  return run;
}

/** Effect line for the log: the labels of the batch just dealt. */
function labelShift(run: RunV2): string {
  const batch = run.ideas.filter((i) => i.source === "ai-draftday" && i.dealt === run.batches);
  const counts = new Map<string, number>();
  for (const i of batch) {
    const l = run.measure?.points[i.id]?.label;
    if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
  }
  return `New cards: ${[...counts.entries()].map(([l, n]) => `${n} ${l}`).join(", ")}`;
}

// ---------------------------------------------------------------- my ideas

export function loadEssayIdeas(run: RunV2): RunV2 {
  for (const h of ESSAY_IDEAS) {
    if (run.ideas.some((i) => i.source === "human" && i.code === h.code)) continue;
    run.ideas.push({ id: uid(), code: h.code, source: "human", lane: "me", title: h.title, question: h.question, whyNew: "", builtFrom: [], builtFromTitles: [], level: 0, createdAt: now() });
  }
  return run;
}

export function addMyIdea(run: RunV2, input: { title: string; question: string; whyNew?: string }): RunV2 {
  if (!input.title?.trim()) throw new GateError("Give your idea a title.");
  addIdea(run, { source: "human", lane: "me", title: input.title.trim().slice(0, 120), question: (input.question || "").trim().slice(0, 500), whyNew: (input.whyNew || "").trim().slice(0, 300) });
  return run;
}

export function setMyQuestion(run: RunV2, ideaId: string, question: string, whyNew?: string): RunV2 {
  const idea = run.ideas.find((i) => i.id === ideaId);
  if (!idea) throw new GateError("Unknown idea.");
  if (idea.source !== "human") throw new GateError("Only your own ideas can be edited here.");
  if (needsQuestion({ ...idea, question })) throw new GateError("Write a full research question, not the title again.");
  idea.question = question.trim().slice(0, 500);
  if (typeof whyNew === "string") idea.whyNew = whyNew.trim().slice(0, 300);
  return run;
}

/** My idea is placed on the pitch only once it has its own research question. */
export const placeable = (i: IdeaCard) => !needsQuestion(i);

// ---------------------------------------------------------------- the pitch: distance under the hood

export async function measure(run: RunV2): Promise<RunV2> {
  if (!hasBaseline(run)) return run;
  const ideas = run.ideas.filter(placeable);
  // my title-only ideas are embedded too (for "Echoes your idea") but are not placed on the pitch
  const titleOnly = run.ideas.filter((i) => i.source === "human" && !placeable(i));
  const emb = await embedTexts([...ideas, ...titleOnly].map(ideaText));
  const vecs = emb.vectors.slice(0, ideas.length);
  const isPlain = ideas.map((i) => i.source === "ai-plain");
  const s = stats(vecs, isPlain);
  run.echoes = echoes([...ideas, ...titleOnly], emb.vectors, emb.method);
  const cuts = cutsFor(s.z.filter((_, k) => isPlain[k]), { method: emb.method, ceiling: (1 - s.mu0) / s.sigma0 });
  run.measure = {
    method: emb.method,
    model: emb.model,
    note: emb.note,
    n: isPlain.filter(Boolean).length,
    mu0: s.mu0,
    sigma0: s.sigma0,
    cuts,
    points: Object.fromEntries(ideas.map((i, k) => [i.id, { dist: s.dists[k], z: s.z[k], angle: s.angle[k], label: labelFor(s.z[k], cuts), ...(i.source !== "ai-plain" && lowConfidence(i) ? { low: true } : {}) }])),
    computedAt: now(),
  };
  return run;
}

export function confirmPitch(run: RunV2): RunV2 {
  const onPitch = run.ideas.filter((i) => i.source !== "ai-plain" && run.measure?.points[i.id]);
  if (onPitch.length < DRAFT_SIZE) throw new GateError(`You need at least ${DRAFT_SIZE} idea cards on the pitch to draft.`);
  run.pitchConfirmedAt = now();
  return run;
}

export function reopenPitch(run: RunV2): RunV2 {
  run.pitchConfirmedAt = undefined;
  return run;
}

/**
 * "Echoes your idea": a Draft Day card that sits closer to one of my ideas than any plain-prompt idea does,
 * and above a floor for the method. A distance, not a model's opinion.
 */
export const ECHO_FLOOR = { embeddings: 0.8, tfidf: 0.3 } as const;
export function echoes(ideas: IdeaCard[], vectors: number[][], method: "embeddings" | "tfidf"): Record<string, string> {
  const sim = (a: number, b: number) => 1 - cosineDistance(vectors[a], vectors[b]);
  const idx = (pred: (i: IdeaCard) => boolean) => ideas.map((i, k) => (pred(i) ? k : -1)).filter((k) => k >= 0);
  const mine = idx((i) => i.source === "human");
  const plain = idx((i) => i.source === "ai-plain");
  const ai = idx((i) => i.source === "ai-draftday");
  if (!mine.length) return {};
  let ref: number = ECHO_FLOOR[method];
  for (const p of plain) for (const h of mine) ref = Math.max(ref, sim(p, h));
  const out: Record<string, string> = {};
  for (const a of ai) {
    let best = -1;
    let code = "";
    for (const h of mine) {
      const v = sim(a, h);
      if (v > best) [best, code] = [v, ideas[h].code];
    }
    if (best > ref) out[ideas[a].id] = code;
  }
  return out;
}
