// Draft Day v2 engine: every action takes a run and returns it. Gates are enforced here, on the server.
import { embedTexts } from "../embed.ts";
import { isMock, lanes as configuredLanes, primaryLane, type Lane } from "../env.ts";
import { ask } from "../llm.ts";
import { computeNovelty as stats, ideaText, lowConfidenceQuestion, needsQuestion, questionOnlyText, questionText, tfidfVectors, topicText } from "../novelty.ts";
import { loadPrompt } from "../prompts.ts";
import { flagUnverified } from "../citations.ts";
import { ESSAY_IDEAS, MOCK_BASELINE_V2, SCRIPTED_BRANCHES, comboIds, comboText, comboTitles, combos, firstHand, mockCombos, mockDeck, mockIdeas, orderByDirections, toDeck, type Combo } from "./deck.ts";
import { cutsFor, labelFor } from "./labels.ts";
import { BRANCH_GROUPS, BaselineV2OutSchema, BranchOutSchema, DeckOutSchema, IdeasOutSchema, type Branch, type BranchGroup, type BranchOut, type IdeasOut, type CardType, type ChatEntryV2, type IdeaCard, type Placement, type PlayerCard, type Rating, type RunV2, type Source } from "./types.ts";
import { cosineDistance } from "../novelty.ts";
import { mapIsFresh, seedKeyOf } from "./rounds.ts";
export { maxRound, mapIsConfirmed, mapIsFresh, seedKeyOf } from "./rounds.ts";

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

// ---------------------------------------------------------------- round 2, step 1: branch the seed

export const BRANCHES_EACH = 3; // directions asked for in each of the three groups
export const MIN_BRANCHES = 6; // fewer than this is not a map
const MAX_PER_GROUP = 4;
const MAX_MINE = 6;

/** Tidy a model's directions. Returns null if there are too few to be a map. A direction never carries a citation. */
export function cleanBranches(data: BranchOut): Branch[] | null {
  const seen = new Set<string>();
  const items: Branch[] = [];
  for (const group of BRANCH_GROUPS) {
    let n = 0;
    for (const raw of data[group] ?? []) {
      if (n >= MAX_PER_GROUP) break;
      const title = String(raw.title ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
      const text = String(raw.text ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
      if (!title || !text || seen.has(title.toLowerCase())) continue;
      if (flagUnverified(`${title}. ${text}`).some((seg) => seg.unverified)) continue;
      seen.add(title.toLowerCase());
      items.push({ id: `${group[0]}${++n}`, group, title, text, source: "ai-draftday" });
    }
  }
  return items.length >= MIN_BRANCHES && BRANCH_GROUPS.every((g) => items.some((i) => i.group === g)) ? items : null;
}

function needMap(run: RunV2) {
  if (!run.player.confirmedAt) throw new GateError("Lock in your player card first.");
}

/** Branch my seed into directions: other courts, other players, distant fields. Nothing is dealt yet. */
export async function branchSeed(run: RunV2): Promise<RunV2> {
  needMap(run);
  const lane = laneFor(run);
  const res = await ask({
    step: "2 Deck: branch the seed",
    lane,
    prompt: loadPrompt("branch", { player: playerText(run.player), seed: run.player.bug.trim(), each: BRANCHES_EACH }),
    schema: BranchOutSchema,
    purpose: "ideas",
    effort: "low",
    maxTokens: 2500,
    timeoutMs: 90_000,
    mock: () => SCRIPTED_BRANCHES,
  });
  logChat(run, res.entry, "player card (sport, place, data, methods, what bugs me)", res.fellBack);
  // never fill a failed live call with scripted directions: they would be about someone else's seed
  const items = res.fellBack ? null : cleanBranches(res.data);
  if (!items) {
    const msg = "The model call failed or gave too few directions, so no map was drawn. Try again (details in the chatlog).";
    if (!run.notices.includes(msg)) run.notices.push(msg);
    return run;
  }
  const mine = (mapIsFresh(run) ? run.branches!.items : []).filter((b) => b.source === "human"); // my own directions survive a redraw
  run.branches = {
    seed: run.player.bug.trim(),
    seedSport: run.player.sport.trim(),
    seedKey: seedKeyOf(run.player),
    items: [...items, ...mine],
    picked: [],
    lane: lane.id,
    at: now(),
  };
  change(run, `Branched my seed into ${items.length} directions`, `${BRANCH_GROUPS.map((g) => `${items.filter((i) => i.group === g).length} ${g}`).join(", ")}`);
  return run;
}

/** A direction typed by me. It is labelled human and is never rewritten. */
export function addMyBranch(run: RunV2, input: { group?: string; title?: string; text?: string }): RunV2 {
  needMap(run);
  if (!mapIsFresh(run)) throw new GateError("Draw the map first.");
  const b = run.branches!;
  const group = BRANCH_GROUPS.find((g) => g === input.group) as BranchGroup | undefined;
  if (!group) throw new GateError("Pick a group for your direction.");
  const title = (input.title ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!title) throw new GateError("Give your direction a name.");
  if (b.items.some((i) => i.title.toLowerCase() === title.toLowerCase())) throw new GateError("That direction is already on the map.");
  const mine = b.items.filter((i) => i.source === "human");
  if (mine.length >= MAX_MINE) throw new GateError(`You can add up to ${MAX_MINE} directions of your own.`);
  b.items.push({ id: `m${Math.max(0, ...mine.map((i) => parseInt(i.id.slice(1), 10) || 0)) + 1}`, group, title, text: (input.text ?? "").replace(/\s+/g, " ").trim().slice(0, 140), source: "human" });
  b.confirmedAt = undefined; // a changed map needs my click again
  change(run, `Added my own direction: ${title}`);
  return run;
}

/** My click on the map: the deck will be dealt from these directions. */
function chooseDirections(run: RunV2, ids: string[]) {
  const b = run.branches!;
  const known = new Set(b.items.map((i) => i.id));
  if (ids.some((id) => !known.has(id))) throw new GateError("One of those directions is not on the map.");
  const keep = b.items.filter((i) => ids.includes(i.id));
  if (!keep.length) throw new GateError("Keep at least one direction to deal from.");
  const picked = keep.map((i) => i.id);
  const changed = !b.confirmedAt || b.skipped || picked.join("|") !== b.picked.join("|");
  b.picked = picked;
  b.skipped = false;
  b.confirmedAt = now();
  if (changed) change(run, `Kept ${keep.length} of ${b.items.length} directions`, keep.map((k) => k.title).join(", "));
}

/** If the model is down, or I want my card as it is: deal without a map. The log says so. */
export function skipBranches(run: RunV2): RunV2 {
  needMap(run);
  const base = mapIsFresh(run) ? run.branches! : { seed: run.player.bug.trim(), seedSport: run.player.sport.trim(), seedKey: seedKeyOf(run.player), items: [], lane: "none", at: now() };
  run.branches = { ...base, picked: [], skipped: true, confirmedAt: now() };
  change(run, "Skipped the map: dealt from my card alone");
  return run;
}

const pickedBranches = (run: RunV2): Branch[] => (run.branches?.picked ?? []).map((id) => run.branches!.items.find((i) => i.id === id)).filter((b): b is Branch => Boolean(b));

function directionsText(picked: Branch[]): string {
  if (!picked.length) return "(none kept: deal from the player card alone)";
  return BRANCH_GROUPS.flatMap((g) => {
    const rows = picked.filter((b) => b.group === g);
    return rows.length ? [`${g}:`, ...rows.map((b) => `- ${b.title}: ${b.text || "(no note)"}`)] : [];
  }).join("\n");
}

// ---------------------------------------------------------------- round 2: the deck

export async function dealDeck(run: RunV2, opts: { picked?: string[] } = {}): Promise<RunV2> {
  if (!run.player.confirmedAt) throw new GateError("Lock in your player card first.");
  // a night saved before the map existed already has a deck: it may deal again without one
  const legacy = run.deals > 0 && !run.branches;
  if (!legacy) {
    if (!run.branches) throw new GateError("Branch your starting point first: the map comes before the deck.");
    if (!mapIsFresh(run)) throw new GateError("Your player card changed since the map was drawn. Branch again.");
    if (opts.picked) chooseDirections(run, opts.picked);
    if (!run.branches.confirmedAt) throw new GateError("Choose the directions to deal from first.");
  }
  const picked = pickedBranches(run);
  const deal = run.deals + 1;
  const res = await ask({
    step: "2 Deck: deal",
    lane: laneFor(run),
    prompt: loadPrompt("deck", { player: playerText(run.player), directions: directionsText(picked) }),
    schema: DeckOutSchema,
    purpose: "ideas",
    effort: "low",
    maxTokens: 4000,
    mock: () => mockDeck(deal, picked),
  });
  logChat(run, res.entry, picked.length ? `player card + ${picked.length} kept directions` : "player card", res.fellBack);
  run.deck = toDeck(orderByDirections(res.data, picked), deal);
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
          prompt: loadPrompt("baseline2"), // the same plain prompt; each idea also gives a one-line method (18 Dec)
          schema: BaselineV2OutSchema,
          purpose: "ideas",
          timeoutMs: 120_000,
          mock: () => ({ ideas: MOCK_BASELINE_V2[r % MOCK_BASELINE_V2.length] }),
        }).then((res) => {
          logChat(run, res.entry, "none: plain prompt, no player card, no memory", res.fellBack);
          for (const p of res.data.ideas.slice(0, 10)) addIdea(run, { source: "ai-plain", lane: res.fellBack ? "mock" : lane.id, title: p.title, question: p.question, method: (p.method ?? "").slice(0, 400), whyNew: "" });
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
      method: (out.method ?? "").trim().slice(0, 400),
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

export function addMyIdea(run: RunV2, input: { title: string; question: string; method?: string; whyNew?: string }): RunV2 {
  if (!input.title?.trim()) throw new GateError("Give your idea a title.");
  addIdea(run, { source: "human", lane: "me", title: input.title.trim().slice(0, 120), question: (input.question || "").trim().slice(0, 500), method: (input.method || "").trim().slice(0, 400), whyNew: (input.whyNew || "").trim().slice(0, 300) });
  return run;
}

export function setMyQuestion(run: RunV2, ideaId: string, question: string, whyNew?: string): RunV2 {
  return editMine(run, ideaId, { question, whyNew });
}

/**
 * My own words for one of my ideas: its research question and how I would answer it. Nothing is suggested or filled in.
 * The scouts, the literature check and any sheet were made on the old words, so they are cleared and asked again.
 */
function editMine(run: RunV2, ideaId: string, input: { question: string; method?: string; whyNew?: string }): RunV2 {
  const idea = run.ideas.find((i) => i.id === ideaId);
  if (!idea) throw new GateError("Unknown idea.");
  if (idea.source !== "human") throw new GateError("Only your own ideas can be edited here.");
  const question = (input.question ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  if (needsQuestion({ ...idea, question })) throw new GateError("Write a full research question, not the title again.");
  const method = typeof input.method === "string" ? input.method.replace(/\s+/g, " ").trim().slice(0, 400) : (idea.method ?? "");
  const whyNew = typeof input.whyNew === "string" ? input.whyNew.trim().slice(0, 300) : idea.whyNew;
  if (question === idea.question && method === (idea.method ?? "") && whyNew === idea.whyNew) return run;
  const judged = question !== idea.question || method !== (idea.method ?? "");
  idea.question = question;
  idea.method = method;
  idea.whyNew = whyNew;
  if (judged && run.scouting[ideaId]) {
    delete run.scouting[ideaId];
    delete run.literature[ideaId];
    if (run.finalPick === ideaId) run.finalPick = undefined;
    if (run.sheet?.ideaId === ideaId) run.sheet = undefined;
    run.notices.push(`${idea.code} changed, so its scouting was cleared. Ask the scouts again.`);
  }
  return run;
}

/** Edit my idea, re-measure, and log what the two ratings did. */
export async function editMyIdea(run: RunV2, ideaId: string, input: { question: string; method?: string; whyNew?: string }): Promise<RunV2> {
  const idea = run.ideas.find((i) => i.id === ideaId);
  const before = idea ? ratingText(run, ideaId) : "";
  const was = idea ? { q: idea.question, m: idea.method ?? "" } : null;
  editMine(run, ideaId, input);
  await measure(run);
  if (idea && was && (was.q !== idea.question || was.m !== (idea.method ?? ""))) {
    const what = was.m !== (idea.method ?? "") && was.q !== idea.question ? "question and method" : was.q !== idea.question ? "question" : "method";
    change(run, `Wrote my own ${what} for ${idea.code}`, `${before ? `Before: ${before}. ` : ""}After: ${ratingText(run, ideaId) || "not on the pitch"}`);
  }
  return run;
}

/** "Topic Crowded, question Fresh" for the log. */
export function ratingText(run: RunV2, id: string): string {
  const q = run.measure?.points[id];
  const t = run.measure?.topic?.points[id];
  if (!q) return "";
  return [t ? `topic ${t.label}` : "", `question ${q.label}${q.noMethod ? " (no method)" : ""}`].filter(Boolean).join(", ");
}

/** My idea is placed on the pitch only once it has its own research question. */
export const placeable = (i: IdeaCard) => !needsQuestion(i);

// ---------------------------------------------------------------- the pitch: distance under the hood

/**
 * Two ratings, each like for like against Everyone's pick (18 Dec):
 *  - question (the main one: the pitch ring, the sort order, the sheet). A card with a method is rated on its question
 *    plus method against the plain ideas' questions plus methods. A card without one (all my ideas until I write it),
 *    or any card on a night whose Everyone's pick has no methods, is rated on its question alone against the plain
 *    ideas' questions alone. A method never counts on one side only.
 *  - topic: the title alone, against the plain ideas' titles.
 * A title scored against full questions sits far out only because it is short, so the kinds of text are never mixed.
 */
export async function measure(run: RunV2): Promise<RunV2> {
  if (!hasBaseline(run)) return run;
  const ideas = run.ideas.filter(placeable);
  // my title-only ideas are embedded too (for "Echoes your idea") but are not placed on the pitch
  const titleOnly = run.ideas.filter((i) => i.source === "human" && !placeable(i));
  const all = [...ideas, ...titleOnly];
  const kinds = [ideas.map(questionText), ideas.map(questionOnlyText), ideas.map(topicText), all.map(ideaText)];
  // each kind of text is embedded on its own, so under word matching one kind's words never weight another's
  // (editing a question must not move a topic rating); if the service answered some calls and not others, all of them
  // fall back to word matching, so the ratings are never measured two different ways
  let parts = await Promise.all(kinds.map((t) => embedTexts(t)));
  if (new Set(parts.map((p) => p.method)).size > 1) {
    const off = parts.find((p) => p.method === "tfidf")!;
    parts = kinds.map((t) => ({ ...off, vectors: tfidfVectors(t).vectors }));
  }
  const [qmEmb, qoEmb, tEmb, fEmb] = parts;
  const emb = qmEmb;
  const isPlain = ideas.map((i) => i.source === "ai-plain");
  const rate = (vecs: number[][], low: (i: IdeaCard) => boolean): Rating => {
    const s = stats(vecs, isPlain);
    const cuts = cutsFor(s.z.filter((_, k) => isPlain[k]), { method: emb.method, ceiling: (1 - s.mu0) / s.sigma0 });
    const points = Object.fromEntries(ideas.map((i, k) => [i.id, { dist: s.dists[k], z: s.z[k], angle: s.angle[k], label: labelFor(s.z[k], cuts), ...(i.source !== "ai-plain" && low(i) ? { low: true } : {}) }]));
    return { mu0: s.mu0, sigma0: s.sigma0, cuts, points };
  };
  const plainWithMethod = ideas.filter((i) => i.source === "ai-plain" && i.method?.trim()).length;
  const baseHasMethods = plainWithMethod === isPlain.filter(Boolean).length;
  const qm = rate(qmEmb.vectors, (i) => lowConfidenceQuestion(i, true));
  const qo = rate(qoEmb.vectors, (i) => lowConfidenceQuestion(i, false));
  const main = baseHasMethods ? qm : qo;
  const points: Record<string, Placement> = {};
  for (const i of ideas) {
    const withMethod = baseHasMethods && (i.source === "ai-plain" || Boolean(i.method?.trim()));
    points[i.id] = withMethod ? qm.points[i.id] : { ...qo.points[i.id], ...(baseHasMethods && i.source !== "ai-plain" ? { cuts: qo.cuts } : {}), ...(i.source !== "ai-plain" && !i.method?.trim() ? { noMethod: true } : {}) };
  }
  const topic = rate(tEmb.vectors, () => false);
  run.echoes = echoes(all, fEmb.vectors, emb.method);
  run.measure = {
    method: emb.method,
    model: emb.model,
    note: emb.note,
    n: isPlain.filter(Boolean).length,
    mu0: main.mu0,
    sigma0: main.sigma0,
    cuts: main.cuts,
    points,
    basis: "question+method",
    topic,
    plainWithMethod,
    questionOnly: { mu0: qo.mu0, sigma0: qo.sigma0, cuts: qo.cuts },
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
