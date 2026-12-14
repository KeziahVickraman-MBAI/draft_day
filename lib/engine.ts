// The six-step journey. Every action takes a Run and returns the updated Run.
// Human gates are enforced here (server side), not only in the UI.
import { FAMILY_ORDER, FAMILIES } from "../config/cards.ts";
import { HUMAN_IDEAS, SAMPLE_BRIEF } from "../config/seed.ts";
import { SCOUTS, clampScore, enforcePenalty } from "../config/scouts.ts";
import { embedTexts } from "./embed.ts";
import { claudeCardsModel, isMock, lanes as configuredLanes, primaryLane, type Lane } from "./env.ts";
import { ask } from "./llm.ts";
import { mockBaseline, mockCards, mockPlan, mockProposal, mockProspects, mockScout } from "./mock.ts";
import { computeNovelty as computeStats, ideaText, keywords, needsQuestion, wordCount } from "./novelty.ts";
import { searchWorks } from "./openalex.ts";
import { briefText, loadPrompt } from "./prompts.ts";
import { MAX_KEEP, latestJudgement, maxStep, totalScore } from "./steps.ts";
export { MAX_KEEP, latestJudgement, maxStep, totalScore };
import {
  BaselineOutSchema,
  CardsOutSchema,
  PlanOutSchema,
  ProposalOutSchema,
  ProspectsOutSchema,
  ScoutOutSchema,
  type Brief,
  type Card,
  type ChatEntry,
  type Idea,
  type Judgement,
  type Proposal,
  type Run,
  type IterationKind,
  type ScoutReview,
  type Source,
} from "./types.ts";

export class GateError extends Error {}

const now = () => new Date().toISOString();
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const BASELINE_RUNS = 3;

const PREFIX: Record<Source, string> = { human: "H", "ai-plain": "A", "ai-draftday": "P" };

export function nextCode(run: Run, source: Source): string {
  const p = PREFIX[source];
  const nums = run.ideas.filter((i) => i.source === source).map((i) => parseInt(i.code.slice(1), 10) || 0);
  return `${p}${(nums.length ? Math.max(...nums) : 0) + 1}`;
}

function log(run: Run, entry: ChatEntry, fellBack = false) {
  run.chatlog.push(entry);
  if (fellBack && entry.note && !run.notices.includes(entry.note)) run.notices.push(entry.note);
}

/**
 * Draft Day writes "What changed" (and "Effect" when it can measure one). "Why" stays empty for me to write,
 * unless I already gave a reason in the app (accept/override), which is my own words.
 */
function autoIteration(run: Run, kind: IterationKind, what: string, opts: { why?: string; effect?: string } = {}) {
  run.iterations.push({ at: now(), what, why: opts.why ?? "", effect: opts.effect ?? "", auto: true, kind });
}

/** Log a change of prompt version (prompts/active.json). The first sighting only records the versions. */
export function trackPromptVersions(run: Run, active: Record<string, string>): Run {
  const prev = run.promptVersions;
  if (prev) {
    const changed = Object.keys(active).filter((k) => prev[k] && prev[k] !== active[k]);
    for (const k of changed) autoIteration(run, "prompt", `Changed the ${k} prompt: ${prev[k]} → ${active[k]}`);
  }
  run.promptVersions = { ...active };
  return run;
}

const groupMean = (run: Run, source: Source): number | undefined => {
  const zs = run.ideas.filter((i) => i.source === source && !i.parked && !needsQuestion(i)).map((i) => run.novelty?.points[i.id]?.z).filter((z): z is number => z !== undefined);
  return zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : undefined;
};
const sgn = (z?: number) => (z === undefined ? "–" : `${z >= 0 ? "+" : "−"}${Math.abs(z).toFixed(1)}σ`);

// ---------------- create ----------------

export function createRun(): Run {
  const mode = isMock() ? "mock" : "live";
  const t = now();
  const run: Run = {
    id: uid(),
    createdAt: t,
    updatedAt: t,
    mode,
    lanes: configuredLanes().map((l) => l.id),
    brief: { sport: "", data: "", methods: "", question: "", limits: "" },
    cards: [],
    dealCount: 0,
    ideas: [],
    keptIds: [],
    proposals: {},
    judgements: [],
    decisions: {},
    chatlog: [],
    iterations: [],
    notices: [],
  };
  for (const h of HUMAN_IDEAS) {
    run.ideas.push({
      id: uid(),
      code: h.code,
      source: "human",
      lane: "me",
      title: h.title,
      question: h.question,
      trigger: h.trigger,
      parked: h.parked,
      createdAt: t,
    });
  }
  return run;
}

// ---------------- step 1: brief ----------------

export function updateBrief(run: Run, brief: Partial<Brief>): Run {
  if (run.brief.confirmedAt) throw new GateError("The brief is confirmed. Reopen it to edit.");
  run.brief = { ...run.brief, ...pickBrief(brief) };
  return run;
}

function pickBrief(b: Partial<Brief>): Partial<Brief> {
  const out: Partial<Brief> = {};
  for (const k of ["sport", "data", "methods", "question", "limits"] as const) {
    if (typeof b[k] === "string") out[k] = (b[k] as string).slice(0, 2000);
  }
  return out;
}

export function loadSampleBrief(run: Run): Run {
  return updateBrief(run, SAMPLE_BRIEF);
}

export function confirmBrief(run: Run): Run {
  const b = run.brief;
  const missing = (["sport", "data", "methods", "question", "limits"] as const).filter((k) => !b[k].trim());
  if (missing.length) throw new GateError(`Answer all five questions first (missing: ${missing.join(", ")}).`);
  const fields = ["sport", "data", "methods", "question", "limits"] as const;
  const prev = run.briefConfirmed;
  if (prev) {
    const changed = fields.filter((k) => prev[k] !== b[k]);
    if (changed.length) autoIteration(run, "brief", `Edited the brief: ${changed.map((k) => BRIEF_LABEL[k]).join(", ")}`);
  }
  run.briefConfirmed = { sport: b.sport, data: b.data, methods: b.methods, question: b.question, limits: b.limits };
  run.brief.confirmedAt = now();
  return run;
}

const BRIEF_LABEL = { sport: "sport and role", data: "data", methods: "methods", question: "question", limits: "limits" } as const;

export function reopenBrief(run: Run): Run {
  run.brief.confirmedAt = undefined;
  return run;
}

// ---------------- step 2: explore ----------------

export async function dealCards(run: Run): Promise<Run> {
  if (!run.brief.confirmedAt) throw new GateError("Confirm the brief before dealing cards.");
  const dealNo = run.dealCount;
  const primary = primaryLane();
  // Cards are a tiny job: use the small, fast Claude model, and retry on the main lane if it fails.
  const lane =
    primary.kind === "claude"
      ? { ...primary, model: claudeCardsModel(), id: `claude:${claudeCardsModel()}` }
      : primary;
  const cardsAsk = (l: typeof lane) =>
    ask({
    step: "2 Explore: deal cards",
    lane: l,
    prompt: loadPrompt("cards", { brief: briefText(run.brief) }),
    schema: CardsOutSchema,
    purpose: "ideas",
    effort: "low",
    maxTokens: 2000,
    mock: () => mockCards(run.brief, dealNo),
  });
  let res = await cardsAsk(lane);
  if (res.fellBack && lane !== primary) {
    log(run, res.entry, true);
    res = await cardsAsk(primary);
  }
  log(run, res.entry, res.fellBack);
  // one card per family, in family order; fill any gap from the default deck
  const fallback = mockCards(run.brief, dealNo).cards;
  // append (never drop old cards: prospects keep a reference to the card they came from)
  const hand = FAMILY_ORDER.map((family, i) => {
    const c = res.data.cards.find((x) => x.family === family) ?? fallback[i];
    return { id: `${family}-${dealNo}-${uid().slice(0, 4)}`, family, title: c.title, prompt: c.prompt } as Card;
  });
  run.cards.push(...hand);
  if (dealNo > 0) autoIteration(run, "card", `Dealt the cards again (deal ${dealNo + 1})`);
  run.dealCount = dealNo + 1;
  run.chosenCardId = undefined;
  return run;
}

export function customCard(run: Run, input: { family?: string; title: string; prompt: string }): Run {
  if (!run.brief.confirmedAt) throw new GateError("Confirm the brief first.");
  if (!input.title?.trim() || !input.prompt?.trim()) throw new GateError("A card needs a title and a provocation.");
  const family = (FAMILY_ORDER as string[]).includes(input.family || "") ? (input.family as Card["family"]) : "move";
  const card: Card = { id: `custom-${uid()}`, family, title: input.title.trim().slice(0, 80), prompt: input.prompt.trim().slice(0, 600), custom: true };
  run.cards.push(card);
  run.chosenCardId = card.id;
  autoIteration(run, "card", `Wrote my own ${FAMILIES[family].label} card: "${card.title}"`);
  return run;
}

export function pickCard(run: Run, cardId: string): Run {
  if (!run.brief.confirmedAt) throw new GateError("Confirm the brief first.");
  const card = run.cards.find((c) => c.id === cardId);
  if (!card) throw new GateError("Unknown card.");
  if (run.chosenCardId !== cardId) autoIteration(run, "card", `Picked the ${FAMILIES[card.family].label} card: "${card.title}"`);
  run.chosenCardId = cardId;
  return run;
}

// ---------------- step 3: prospects ----------------

export function addHumanIdea(run: Run, input: { title: string; question: string; trigger?: string }): Run {
  if (!input.title?.trim()) throw new GateError("Give the idea a title.");
  run.ideas.push({
    id: uid(),
    code: nextCode(run, "human"),
    source: "human", // typed by me, never generated
    lane: "me",
    title: input.title.trim().slice(0, 200),
    question: (input.question || "").trim().slice(0, 400), // empty = "not scored" until I write one
    trigger: input.trigger?.trim() || undefined,
    createdAt: now(),
  });
  return run;
}

/** I write (or rewrite) the one-sentence research question of one of my own ideas. */
export function setQuestion(run: Run, ideaId: string, question: string): Run {
  if (run.keptConfirmedAt) throw new GateError("Keeps are confirmed. Reopen Prospects to edit a question.");
  const idea = run.ideas.find((i) => i.id === ideaId);
  if (!idea) throw new GateError("Unknown idea.");
  if (idea.source !== "human") throw new GateError("Only your own ideas take a question here.");
  const q = (question || "").trim().slice(0, 400);
  if (needsQuestion({ ...idea, question: q })) throw new GateError("Write a research question that says more than the title.");
  idea.question = q;
  return run;
}

/** Paste the ideas from an ordinary ChatGPT session (essay Section 2.1) as ai-plain ideas. */
export function pasteBaseline(run: Run, input: { text: string; label?: string; inBaseline?: boolean }): Run {
  const lines = (input.text || "")
    .split("\n")
    .map((l) => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "").trim())
    .filter((l) => l.length > 3)
    .slice(0, 40);
  if (!lines.length) throw new GateError("Paste one idea per line.");
  const lane = (input.label || "chatgpt (pasted)").slice(0, 40);
  for (const l of lines) {
    const [title, ...rest] = l.split(/\s[–—:-]\s|:\s/);
    run.ideas.push({
      id: uid(),
      code: nextCode(run, "ai-plain"),
      source: "ai-plain",
      lane,
      title: title.trim().slice(0, 200),
      question: (rest.join(" — ") || l).trim().slice(0, 400),
      inBaseline: input.inBaseline !== false,
      createdAt: now(),
    });
  }
  return run;
}

export async function runBaseline(run: Run): Promise<Run> {
  const lanes = configuredLanes();
  const tasks: Promise<void>[] = [];
  const results: { lane: Lane; runNo: number; ideas: { title: string; question: string }[]; entry: ChatEntry; fellBack: boolean }[] = [];
  for (const lane of lanes) {
    for (let r = 0; r < BASELINE_RUNS; r++) {
      tasks.push(
        ask({
          step: `3 Prospects: baseline run ${r + 1} (no brief)`,
          lane,
          prompt: loadPrompt("baseline"),
          schema: BaselineOutSchema,
          purpose: "ideas",
          mock: () => mockBaseline(r),
        }).then((res) => {
          results.push({ lane, runNo: r + 1, ideas: res.data.ideas, entry: res.entry, fellBack: res.fellBack });
        }),
      );
    }
  }
  await Promise.all(tasks);
  results.sort((a, b) => a.lane.id.localeCompare(b.lane.id) || a.runNo - b.runNo);
  for (const r of results) {
    log(run, r.entry, r.fellBack);
    for (const i of r.ideas.slice(0, 12)) {
      run.ideas.push({
        id: uid(),
        code: nextCode(run, "ai-plain"),
        source: "ai-plain",
        lane: r.fellBack ? "mock" : r.lane.id,
        title: i.title,
        question: i.question,
        baselineRun: r.runNo,
        inBaseline: true,
        createdAt: now(),
      });
    }
  }
  return run;
}

export function hasBaseline(run: Run): boolean {
  return run.ideas.filter((i) => i.source === "ai-plain" && i.inBaseline).length >= 2;
}

export async function generateProspects(run: Run): Promise<Run> {
  const card = run.cards.find((c) => c.id === run.chosenCardId);
  if (!run.brief.confirmedAt || !card) throw new GateError("Pick a what-if card before generating prospects.");
  if (run.keptConfirmedAt) throw new GateError("Prospects are locked after you confirm your keeps.");
  if (!run.ideas.some((i) => i.source === "ai-plain" && i.lane !== "chatgpt (pasted)" && i.baselineRun)) await runBaseline(run);

  const lanes = configuredLanes();
  if (lanes[0].kind === "mock" && run.ideas.some((i) => i.source === "ai-draftday")) {
    throw new GateError("The sample deck has 12 prospects and they are already dealt. Add live keys for more.");
  }
  const perLane = lanes[0].kind === "mock" ? 12 : lanes.length > 1 ? 4 : 6;
  const results = await Promise.all(
    lanes.map((lane) =>
      ask({
        step: `3 Prospects: generate (${FAMILIES[card.family].label} card)`,
        lane,
        prompt: loadPrompt("prospects", { brief: briefText(run.brief), family: `${FAMILIES[card.family].label} · ${FAMILIES[card.family].mechanism}`, card: `${card.title}. ${card.prompt}`, n: perLane }),
        schema: ProspectsOutSchema,
        purpose: "ideas",
        mock: mockProspects,
      }).then((res) => ({ lane, res })),
    ),
  );
  for (const { lane, res } of results) {
    log(run, res.entry, res.fellBack);
    for (const p of res.data.ideas.slice(0, perLane)) {
      run.ideas.push({
        id: uid(),
        code: nextCode(run, "ai-draftday"),
        source: "ai-draftday",
        lane: res.fellBack ? "mock" : lane.id,
        title: p.title,
        question: p.question,
        sport: p.sport,
        method: p.method,
        data: p.data,
        growsFrom: p.growsFrom,
        cardId: card.id,
        createdAt: now(),
      });
    }
  }
  await computeNovelty(run);
  return run;
}

/** My "Recompute σ" click: re-score and log it, with the change in each group's average as the effect. */
export async function rescore(run: Run): Promise<Run> {
  const before = run.novelty ? { method: run.novelty.method, p: groupMean(run, "ai-draftday"), h: groupMean(run, "human") } : null;
  await computeNovelty(run);
  if (before && run.novelty) {
    const p = groupMean(run, "ai-draftday");
    const h = groupMean(run, "human");
    const parts = [`Draft Day average ${sgn(before.p)} → ${sgn(p)}`, `mine ${sgn(before.h)} → ${sgn(h)}`];
    if (before.method !== run.novelty.method) parts.unshift(`distance ${before.method} → ${run.novelty.method}`);
    autoIteration(run, "rescore", `Re-ran the novelty scores (${run.novelty.method === "embeddings" ? run.novelty.model : "TF-IDF"})`, { effect: parts.join("; ") });
  }
  return run;
}

export async function computeNovelty(run: Run): Promise<Run> {
  if (!hasBaseline(run)) throw new GateError("Run the baseline first: the mean needs plain-prompt ideas.");
  // only ideas with a title and their own one-sentence question get a score
  const ideas = run.ideas.filter((i) => !needsQuestion(i));
  const emb = await embedTexts(ideas.map(ideaText));
  const stats = computeStats(emb.vectors, ideas.map((i) => i.source === "ai-plain" && Boolean(i.inBaseline)));
  run.novelty = {
    method: emb.method,
    model: emb.model,
    note: emb.note,
    n: ideas.filter((i) => i.source === "ai-plain" && i.inBaseline).length,
    mu0: stats.mu0,
    sigma0: stats.sigma0,
    points: Object.fromEntries(ideas.map((i, k) => [i.id, { dist: stats.dists[k], z: stats.z[k], angle: stats.angle[k], words: wordCount(i) }])),
    computedAt: now(),
  };
  return run;
}

export function toggleKeep(run: Run, ideaId: string): Run {
  if (run.keptConfirmedAt) throw new GateError("Keeps are confirmed. Reopen Prospects to change them.");
  const idea = run.ideas.find((i) => i.id === ideaId);
  if (!idea) throw new GateError("Unknown idea.");
  if (run.keptIds.includes(ideaId)) run.keptIds = run.keptIds.filter((x) => x !== ideaId);
  else {
    if (needsQuestion(idea)) throw new GateError(`Write a research question for ${idea.code} first, so it can be scored.`);
    if (run.keptIds.length >= MAX_KEEP) throw new GateError(`Keep up to ${MAX_KEEP}.`);
    run.keptIds.push(ideaId);
  }
  return run;
}

export function confirmKeep(run: Run): Run {
  if (!run.keptIds.length) throw new GateError("Keep at least one prospect.");
  const codes = run.keptIds.map((id) => run.ideas.find((i) => i.id === id)?.code ?? "?");
  const what = `Sent ${codes.join(", ")} to the scouts`;
  // reopening and re-sending the same picks is not a change
  const lastKeep = [...run.iterations].reverse().find((it) => it.kind === "keep");
  if (lastKeep?.what !== what) autoIteration(run, "keep", what);
  run.keptConfirmedAt = now();
  return run;
}

export function reopenProspects(run: Run): Run {
  run.keptConfirmedAt = undefined;
  return run;
}

// ---------------- step 4: proposal ----------------

function ideaById(run: Run, id: string): Idea {
  const i = run.ideas.find((x) => x.id === id);
  if (!i) throw new GateError("Unknown idea.");
  return i;
}

export async function draftProposals(run: Run): Promise<Run> {
  if (!run.keptConfirmedAt) throw new GateError("Confirm the prospects you keep first.");
  const todo = run.keptIds.filter((id) => !run.proposals[id]);
  const lane = primaryLane();
  const out = await Promise.all(
    todo.map(async (id) => {
      const idea = ideaById(run, id);
      const res = await ask({
        step: `4 Proposal: ${idea.code}`,
        lane,
        prompt: loadPrompt("proposal", { brief: briefText(run.brief), title: idea.title, question: idea.question, method: idea.method || "(open)", data: idea.data || "(open)" }),
        schema: ProposalOutSchema,
        purpose: "ideas",
        mock: () => mockProposal(idea),
      });
      return { id, res };
    }),
  );
  for (const { id, res } of out) {
    log(run, res.entry, res.fellBack);
    run.proposals[id] = { ideaId: id, ...res.data, updatedAt: now() };
  }
  return run;
}

export function editProposal(run: Run, ideaId: string, fields: Partial<Proposal>): Run {
  const p = run.proposals[ideaId];
  if (!p) throw new GateError("Draft the proposal first.");
  for (const k of ["question", "data", "identification", "contribution", "threat"] as const) {
    if (typeof fields[k] === "string") p[k] = (fields[k] as string).slice(0, 4000);
  }
  p.editedByMe = true;
  p.updatedAt = now();
  return run;
}

// ---------------- step 5: scouts (blind) ----------------

/** What a reviewer is allowed to see. No source, no lane, no code. */
export interface BlindDesign {
  title: string;
  question: string;
  data: string;
  identification: string;
  contribution: string;
  threat: string;
}

export function blindDesign(idea: Idea, p: Proposal): BlindDesign {
  return { title: idea.title, question: p.question, data: p.data, identification: p.identification, contribution: p.contribution, threat: p.threat };
}

export function scoutPrompt(scoutId: ScoutReview["scout"], design: BlindDesign, extra: string) {
  const s = SCOUTS.find((x) => x.id === scoutId)!;
  const r2 = scoutId === "reviewer2";
  return loadPrompt("scout", {
    scoutName: s.name,
    lens: s.lens,
    ask: s.ask,
    a1: s.anchors[1],
    a5: s.anchors[5],
    a10: s.anchors[10],
    extra,
    scoreName: r2 ? "penalty" : "score",
    scoreRange: r2 ? "from 0 to 10 (points to subtract)" : "from 1 to 10",
    ...design,
  });
}

export async function judge(run: Run, ideaId: string): Promise<Run> {
  if (!run.keptIds.includes(ideaId)) throw new GateError("Only kept prospects go to the scouts.");
  const idea = ideaById(run, ideaId);
  const p = run.proposals[ideaId];
  if (!p) throw new GateError("Draft the proposal first.");
  const design = blindDesign(idea, p);
  const z = run.novelty?.points[ideaId]?.z;
  const round = run.judgements.filter((j) => j.ideaId === ideaId).length + 1;

  const query = keywords(`${idea.title} ${p.question}`, 7);
  const lit = await searchWorks(query, 5);
  run.chatlog.push({
    at: now(),
    step: `5 Scouts: Reviewer 2 literature search for ${idea.code}`,
    lane: "openalex",
    model: "OpenAlex works search",
    settings: "per_page=5",
    promptVersion: "-",
    system: "",
    prompt: lit.url,
    response: lit.works.length ? lit.works.map((w, i) => `${i + 1}. ${w.title} (${w.year ?? "n.d."}) ${w.openalexId}`).join("\n") : `(no results: ${lit.status}${lit.error ? `, ${lit.error}` : ""})`,
    mock: false,
  });

  const r2extra = [
    `Novelty index of this idea: ${z === undefined ? "unknown" : `${z >= 0 ? "+" : ""}${z.toFixed(2)}σ`} from the plain-prompt mean. If it is below 1σ you must subtract at least 1 point.`,
    lit.works.length
      ? `The five closest works returned by the OpenAlex literature database (the only works you may mention):\n${lit.works.map((w, i) => `${i + 1}. ${w.title} (${w.year ?? "n.d."})`).join("\n")}`
      : "The literature search returned nothing (offline or empty). Do not name any paper.",
  ].join("\n\n");

  const lane = primaryLane();
  const reviews = await Promise.all(
    SCOUTS.map(async (s) => {
      const res = await ask({
        step: `5 Scouts: ${s.name} on ${idea.code} (round ${round})`,
        lane,
        prompt: scoutPrompt(s.id, design, s.id === "reviewer2" ? r2extra : ""),
        schema: ScoutOutSchema,
        purpose: "scouts",
        mock: () => mockScout(s.id, idea, z, lit.works),
      });
      const score = s.id === "reviewer2" ? enforcePenalty(res.data.score, z) : clampScore(res.data.score);
      return { entry: res.entry, fellBack: res.fellBack, review: { scout: s.id, score, reason: res.data.reason, change: res.data.change, question: res.data.question } as ScoutReview };
    }),
  );
  for (const r of reviews) log(run, r.entry, r.fellBack);
  const rv = reviews.map((r) => r.review);
  const j: Judgement = {
    ideaId,
    round,
    reviews: rv,
    closest: lit.works,
    literatureStatus: lit.status,
    literatureQuery: query,
    total: totalScore(rv),
    at: now(),
  };
  run.judgements.push(j);
  // a new round needs a new human decision
  delete run.decisions[ideaId];
  if (round > 1) {
    const prev = run.judgements.filter((x) => x.ideaId === ideaId && x.round === round - 1)[0];
    autoIteration(run, "rework", `Reworked ${idea.code} and sent it back to the scouts (round ${round})`, { effect: prev ? `Total ${prev.total} → ${j.total}` : "" });
  }
  return run;
}

export function decide(run: Run, ideaId: string, kind: "accept" | "override", reason: string): Run {
  if (!latestJudgement(run, ideaId)) throw new GateError("The scouts have not judged this idea yet.");
  if (!reason?.trim()) throw new GateError("Give a reason for your decision.");
  run.decisions[ideaId] = { ideaId, kind: kind === "override" ? "override" : "accept", reason: reason.trim().slice(0, 1000), at: now() };
  const idea = ideaById(run, ideaId);
  const total = latestJudgement(run, ideaId)!.total;
  // the reason I typed for the decision is my own "why"
  autoIteration(run, "decision", kind === "override" ? `Overrode the scouts on ${idea.code} (total ${total})` : `Accepted the scouts' verdict on ${idea.code} (total ${total})`, {
    why: reason.trim(),
  });
  return run;
}

// ---------------- step 6: plan ----------------

export async function makePlan(run: Run, ideaId: string): Promise<Run> {
  if (!run.decisions[ideaId]) throw new GateError("Accept or override the scouts first.");
  const idea = ideaById(run, ideaId);
  const p = run.proposals[ideaId];
  const j = latestJudgement(run, ideaId)!;
  const feedback = j.reviews.map((r) => r.change).join(" ");
  const res = await ask({
    step: `6 Plan: ${idea.code}`,
    lane: primaryLane(),
    prompt: loadPrompt("plan", { title: idea.title, question: p.question, data: p.data, identification: p.identification, threat: p.threat, feedback }),
    schema: PlanOutSchema,
    purpose: "ideas",
    mock: () => mockPlan(idea, p),
  });
  log(run, res.entry, res.fellBack);

  const terms = [...new Set(res.data.searchTerms.map((t) => t.trim()).filter(Boolean))].slice(0, 5);
  const found = await Promise.all(terms.map((t) => searchWorks(t, 4)));
  const seen = new Set<string>();
  const literature = found.flatMap((r) => r.works).filter((w) => (seen.has(w.openalexId) ? false : (seen.add(w.openalexId), true)));
  for (const r of found) {
    run.chatlog.push({
      at: now(),
      step: `6 Plan: literature map search "${r.query}"`,
      lane: "openalex",
      model: "OpenAlex works search",
      settings: "per_page=4",
      promptVersion: "-",
      system: "",
      prompt: r.url,
      response: r.works.length ? r.works.map((w, i) => `${i + 1}. ${w.title} (${w.year ?? "n.d."}) ${w.openalexId}`).join("\n") : `(no results: ${r.status})`,
      mock: false,
    });
  }
  const status = found.some((r) => r.status === "ok") ? "ok" : found.every((r) => r.status === "offline") ? "offline" : "empty";
  const weeks = res.data.weeks
    .slice(0, 8)
    .map((w, i) => ({ week: i + 1, task: w.task, pass: w.pass, fail: w.fail }));
  run.planIdeaId = ideaId;
  run.plan = { ideaId, weeks, searchTerms: terms, literature, literatureStatus: status, verified: {}, at: now() };
  return run;
}

export function verifySource(run: Run, openalexId: string, checked: boolean): Run {
  if (!run.plan) throw new GateError("Make the plan first.");
  if (!run.plan.literature.some((w) => w.openalexId === openalexId)) throw new GateError("Unknown source.");
  run.plan.verified[openalexId] = Boolean(checked);
  return run;
}

export function addIteration(run: Run, input: { what: string; why: string; effect: string }): Run {
  if (!input.what?.trim()) throw new GateError("Say what you changed.");
  run.iterations.push({ at: now(), what: input.what.trim(), why: (input.why || "").trim(), effect: (input.effect || "").trim(), kind: "manual" });
  return run;
}

export function editIteration(run: Run, index: number, input: { what?: string; why?: string; effect?: string }): Run {
  const it = run.iterations[index];
  if (!it) throw new GateError("Unknown iteration.");
  if (typeof input.what === "string") it.what = input.what;
  if (typeof input.why === "string") it.why = input.why;
  if (typeof input.effect === "string") it.effect = input.effect;
  return run;
}
