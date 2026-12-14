// Draft Day v2, Rounds 4–5: the draft (blind scouts, flags, combos, spread) and the reference sheet.
// Gates are enforced here, on the server. No model scores an idea it wrote: generators and scouts are
// separate calls, scouts never see who wrote an idea, and the flags and the spread meter are distances.
import { embedTexts } from "../embed.ts";
import { ask, redact } from "../llm.ts";
import { cosineDistance, ideaText } from "../novelty.ts";
import { dedupe, searchAllSources } from "../literature.ts";
import type { LitWork } from "../types.ts";
import { loadPrompt } from "../prompts.ts";
import { cardsOf, mergeIdea, rawCard, settingFor } from "./deck.ts";
import { DRAFT_SIZE, GateError, SAMPLE_PLAYER, addIdea, change, confirmPitch, confirmPlayer, createRun, dealDeck, goStranger, laneFor, loadEssayIdeas, logChat, makeIdeas, measure, playerText, updatePlayer } from "./engine.ts";
import { LABEL_MEANING } from "./labels.ts";
import { SCOUTS, blindIdea, mockTake, scoutContext, worksText } from "./scouts.ts";
import { MergeOutSchema, ScoutOutSchema, SheetOutSchema, type DeckCard, type IdeaCard, type LitCheck, type Meter, type RunV2, type ScoutOut, type ScoutTake, type SheetOut, type Spread } from "./types.ts";

const now = () => new Date().toISOString();
const find = (run: RunV2, id: string) => run.ideas.find((i) => i.id === id);
const onPitch = (run: RunV2) => run.ideas.filter((i) => i.source !== "ai-plain" && run.measure?.points[i.id]);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// ---------------------------------------------------------------- literature (six free APIs; never a guess)

// research words that make a search worse, not better
const GENERIC = new Set(
  "really decides decide change changes changed pattern patterns usual statistics miss predict predicts measured measure tested test testing compared comparing using lens borrowing small new dataset hand coding coded broadcast model models data study effect effects most recent counted figures picture missing whether near end close score cost costs actually lift fill next first".split(" "),
);
const STOP = new Set("a an and are as at be by can do does did for from has have how in into is it its of on or that the their this to was what when where which who why will with than then they them there these those not no but if so very about after before over under more less one two other".split(" "));
const SPORTS = /\b(handball|netball|basketball|wnba|nba|football|soccer|cricket|ipl|baseball|mlb|tennis|rugby|hockey|volleyball|athletics|para-athletics|swimming|golf|badminton|cycling|esports|f1|formula one)\b/i;

const words = (text: string) =>
  text.toLowerCase().replace(/[’']s\b/g, "").replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).map((w) => w.replace(/^-+|-+$/g, "")).filter((w) => w.length >= 3 && !STOP.has(w) && !GENERIC.has(w));

/**
 * Short keyword queries for the literature APIs, most precise first: a full research question searches badly.
 * Topic words come from the title, the sport from anywhere in the idea.
 */
export const sportOf = (text: string) => text.match(SPORTS)?.[0].toLowerCase() ?? (/\behf\b|7-metre|passive-play/i.test(text) ? "handball" : undefined);

export function litQueries(idea: { title: string; question: string }): string[] {
  const text = `${idea.title} ${idea.question}`;
  const sport = sportOf(text);
  const t = [...new Set(words(idea.title))].filter((w) => w !== sport);
  const q = [...new Set(words(idea.question))].filter((w) => w !== sport && !t.includes(w) && !/^(singapore|division|league|team|teams|match|matches|player|players|season)$/.test(w));
  const pre = sport ? [sport] : [];
  // with a sport: narrow to broad (its last two title words are often the key phrase); without: title, question, both
  const tries = sport ? [[...pre, ...t.slice(0, 3)], [...pre, ...t.slice(-2)], [...pre, ...t.slice(0, 1)], [...pre, ...q.slice(0, 2)]] : [t.slice(0, 3), q.slice(0, 3), [...t.slice(0, 1), ...q.slice(0, 1)]];
  const out = tries.map((x) => x.join(" ")).filter((x) => x.split(" ").length >= 2);
  return [...new Set(out)];
}
export const litQuery = (idea: { title: string; question: string }) => litQueries(idea)[0] ?? words(idea.title).slice(0, 4).join(" ");

// Similarity of the idea to the closest work's title. Calibrated on real OpenAlex results (15 Dec): a paper on
// "minutes of play before and during a 2-minute suspension" scores 0.76 against the suspension idea (bge-small).
const CLOSE = { embeddings: { low: 0.75, medium: 0.62 }, tfidf: { low: 0.35, medium: 0.18 } } as const;

/**
 * The three closest works the literature APIs return for an idea, re-ranked by similarity to the idea. Cached per idea
 * for the night; an offline result is retried next time, and is never shown as "nothing close".
 */
export async function literature(run: RunV2, idea: IdeaCard): Promise<{ lit: LitCheck; closeness: { meter: Meter; top?: (typeof run.literature)[string][number] } | null }> {
  const cached = run.scouting[idea.id]?.lit;
  let lit: LitCheck;
  if (cached && cached.status !== "offline") lit = cached;
  else {
    // every API in parallel for the most precise query; broader queries only while fewer than three works are found
    const queries = litQueries(idea);
    const sport = sportOf(`${idea.title} ${idea.question}`);
    const tried: string[] = [];
    const tally = new Map<string, { status: "ok" | "offline" | "empty"; n: number; error?: string }>();
    const missed = new Set<string>(); // APIs that failed on at least one search
    let works: LitWork[] = [];
    for (const q of (queries.length ? queries : [litQuery(idea)]).slice(0, 3)) {
      if (works.length >= 3) break;
      tried.push(q);
      const results = await searchAllSources(q, { n: 6, sport });
      for (const r of results) {
        if (r.status === "offline") missed.add(r.source);
        const prev = tally.get(r.source);
        const status = prev?.status === "ok" || r.status === "ok" ? "ok" : prev?.status === "empty" || r.status === "empty" ? "empty" : "offline";
        tally.set(r.source, { status, n: (prev?.n ?? 0) + r.works.length, ...(status === "offline" && r.error ? { error: r.error } : {}) });
      }
      works = dedupe([...works, ...results.flatMap((r) => r.works)]);
      if (results.every((r) => r.status === "offline")) break; // nothing is answering: stop spending
    }
    const sources = [...tally.entries()].map(([source, t]) => ({ source, ...t }));
    const anyAnswered = sources.some((x) => x.status !== "offline");
    // "found nothing" is a claim about the literature, so it needs most of the APIs to have answered every search;
    // otherwise an empty result is "could not check"
    const fullyChecked = sources.length - missed.size >= Math.min(4, sources.length);
    const res = {
      status: (works.length ? "ok" : fullyChecked ? "empty" : "offline") as LitCheck["status"],
      query: tried.join(" | "),
      url: "",
      error: anyAnswered ? undefined : sources.map((x) => `${x.source}: ${x.error ?? "no answer"}`).join("; "),
    };
    if (works.length > 1) {
      const emb = await embedTexts([ideaText(idea), ...works.map((w) => w.title)]);
      const sims = works.map((_, k) => 1 - cosineDistance(emb.vectors[0], emb.vectors[k + 1]));
      works = works.map((w, k) => ({ w, s: sims[k] })).sort((a, b) => b.s - a.s).map((x) => x.w);
    }
    lit = { status: res.status, query: res.query, url: res.url, works: works.slice(0, 3), sources, ...(res.error ? { error: redact(res.error).slice(0, 200) } : {}) };
    if (lit.works.length) run.literature[idea.id] = lit.works;
  }
  if (lit.status === "offline") return { lit, closeness: null };
  if (!lit.works.length) return { lit, closeness: { meter: "high" } };
  const emb = await embedTexts([ideaText(idea), lit.works[0].title]);
  const sim = 1 - cosineDistance(emb.vectors[0], emb.vectors[1]);
  const t = CLOSE[emb.method];
  return { lit, closeness: { meter: sim >= t.low ? "low" : sim >= t.medium ? "medium" : "high", top: lit.works[0] } };
}

// ---------------------------------------------------------------- the scouts

/** Four scouts, each asked twice, all blind. Returns false (and deals nothing) if a live call failed. */
export async function scout(run: RunV2, idea: IdeaCard): Promise<boolean> {
  const lane = laneFor(run);
  const { lit, closeness } = await literature(run, idea);
  const context = scoutContext(run.player);
  const blind = blindIdea(idea);
  const jobs = SCOUTS.flatMap((def) =>
    [0, 1].map((t) => {
      if (def.id === "reviewer2" && lit.status === "offline") return Promise.resolve(null);
      return ask<ScoutOut>({
        step: `4 Draft: ${def.name} on ${idea.code}, try ${t + 1}`, // the step label is for my chatlog; the scout never sees it
        lane,
        prompt: loadPrompt("scout2", {
          name: def.name,
          ask: def.ask,
          lens: def.lens,
          low: def.anchors.low,
          medium: def.anchors.medium,
          high: def.anchors.high,
          context,
          idea: blind,
          extra: def.id === "reviewer2" ? `\nThe closest works the literature search returned:\n${worksText(lit.works)}` : "",
        }),
        schema: ScoutOutSchema,
        purpose: "scouts",
        effort: "low",
        maxTokens: 1500,
        mock: () => mockTake(def.id, idea, run.player, t === 1, closeness) ?? { meter: "medium", line: "No reaction." },
      });
    }),
  );
  const res = await Promise.all(jobs);
  const failed = res.some((r) => r?.fellBack);
  for (const [k, r] of res.entries()) {
    if (!r) continue;
    if (failed && r.entry.note) r.entry.note = r.entry.note.replace("sample data used instead", "nothing was stored");
    const r2 = SCOUTS[Math.floor(k / 2)].id === "reviewer2";
    logChat(run, r.entry, `blind: the idea's title and question only, plus time, data access and methods${r2 ? `, plus ${lit.works.length} works from the literature search` : ""}`, false);
  }
  if (res.some((r) => r?.fellBack)) {
    run.notices.push(`The scouts could not be reached, so ${idea.code} has no scouting yet. Use "Ask the scouts again" (details in the chatlog).`);
    return false;
  }
  const takes: ScoutTake[] = SCOUTS.map((def, k) => {
    const a = res[2 * k];
    const b = res[2 * k + 1];
    if (!a || !b) {
      const why = lit.error ? ` (${lit.error.slice(0, 80)})` : "";
      const line = `Couldn't check: most of the literature APIs did not answer${why}, so whether this has been done is unknown. Ask again later.`;
      return { scout: def.id, meter: null, line, meter2: null, line2: line, unstable: false };
    }
    const clip = (s: string) => s.trim().slice(0, 280);
    return { scout: def.id, meter: a.data.meter, line: clip(a.data.line), meter2: b.data.meter, line2: clip(b.data.line), unstable: a.data.meter !== b.data.meter };
  });
  run.scouting[idea.id] = { ideaId: idea.id, takes, lit, lane: lane.id, at: now() };
  return true;
}

const meterNote = (run: RunV2, id: string) => {
  const s = run.scouting[id];
  if (!s) return "not scouted";
  const short = { methodologist: "Methodologist", dataScout: "Data Scout", coach: "Coach", reviewer2: "Reviewer 2" } as const;
  return s.takes.map((t) => `${short[t.scout]} ${t.meter ?? "unchecked"}${t.unstable ? " (unstable)" : ""}`).join(", ");
};

// ---------------------------------------------------------------- the draft

function needPitch(run: RunV2) {
  if (!run.player.confirmedAt) throw new GateError("Lock in your player card first.");
  if (!run.pitchConfirmedAt) throw new GateError("Confirm the pitch first (Draft from these).");
}

export async function draftCard(run: RunV2, ideaId: string): Promise<RunV2> {
  needPitch(run);
  const idea = find(run, ideaId);
  if (!idea || idea.source === "ai-plain" || !run.measure?.points[ideaId]) throw new GateError("Only cards on the pitch can be drafted.");
  if (run.drafted.includes(ideaId)) return run;
  if (run.drafted.length >= DRAFT_SIZE) throw new GateError("Your team is full: three picks. Release one first.");
  run.drafted.push(ideaId);
  if (!run.scouting[ideaId]) await scout(run, idea);
  await updateSpread(run);
  change(run, `Drafted ${idea.code} (${run.measure.points[ideaId].label})`, `Scouts: ${meterNote(run, ideaId)}`);
  return run;
}

export async function rescout(run: RunV2, ideaId: string): Promise<RunV2> {
  needPitch(run);
  const idea = find(run, ideaId);
  if (!idea || !run.drafted.includes(ideaId)) throw new GateError("Only drafted cards are scouted.");
  const keep = run.scouting[ideaId];
  // keep the literature check unless it was offline; scout() reuses it
  if (keep) run.scouting[ideaId] = { ...keep, takes: [] };
  if (!(await scout(run, idea))) {
    if (keep) run.scouting[ideaId] = keep;
    else delete run.scouting[ideaId];
  }
  return run;
}

export async function releaseCard(run: RunV2, ideaId: string): Promise<RunV2> {
  needPitch(run);
  run.drafted = run.drafted.filter((x) => x !== ideaId);
  if (run.finalPick === ideaId) run.finalPick = undefined;
  await updateSpread(run);
  return run;
}

export async function swapDraft(run: RunV2, out: string, into: string): Promise<RunV2> {
  needPitch(run);
  if (!run.drafted.includes(out)) throw new GateError("That card is not in your team.");
  await releaseCard(run, out);
  return draftCard(run, into);
}

export function setFinalPick(run: RunV2, ideaId: string): RunV2 {
  needPitch(run);
  if (!run.drafted.includes(ideaId)) throw new GateError("Your final pick must be in your team.");
  if (!run.scouting[ideaId]?.takes.length) throw new GateError("Let the scouts see it first.");
  run.finalPick = ideaId;
  return run;
}

/** Combo: merge two drafted cards into one. The merged card is generated, so it is a Draft Day card; both parents stay as they are. */
export async function mergeCards(run: RunV2, aId: string, bId: string): Promise<RunV2> {
  needPitch(run);
  if (aId === bId || !run.drafted.includes(aId) || !run.drafted.includes(bId)) throw new GateError("Combine two different cards from your team.");
  const A = find(run, aId)!;
  const B = find(run, bId)!;
  const lane = laneFor(run);
  const level = Math.max(A.level, B.level);
  const res = await ask({
    step: `4 Draft: combine ${A.code} and ${B.code}`,
    lane,
    prompt: loadPrompt("merge", {
      player: playerText(run.player),
      a: blindIdea(A),
      b: blindIdea(B),
      weeks: run.player.weeks,
      data: run.player.data.join(", ") || "not given",
    }),
    schema: MergeOutSchema,
    purpose: "ideas",
    mock: () => mergeIdea(A, B, level),
  });
  logChat(run, res.entry, "player card + the two ideas' titles and questions", false);
  if (res.fellBack) {
    run.notices.push("The model call failed, so the two cards were not combined. Try again (details in the chatlog).");
    return run;
  }
  const merged = addIdea(run, {
    source: "ai-draftday",
    lane: lane.id,
    title: res.data.title.slice(0, 120),
    question: res.data.question.slice(0, 500),
    whyNew: res.data.whyNew.slice(0, 300),
    builtFrom: [...new Set([...A.builtFrom, ...B.builtFrom])],
    builtFromTitles: [...new Set([...A.builtFromTitles, ...B.builtFromTitles])],
    level,
    mergedFrom: [A.code, B.code],
  });
  run.drafted = [...run.drafted.filter((x) => x !== aId && x !== bId), merged.id];
  if (run.finalPick === aId || run.finalPick === bId) run.finalPick = undefined;
  await measure(run);
  await scout(run, merged);
  await updateSpread(run);
  change(run, `Combined ${A.code} and ${B.code} into ${merged.code}`, `${run.measure?.points[merged.id]?.label ?? "not placed"}; scouts: ${meterNote(run, merged.id)}`);
  return run;
}

/**
 * Spread meter: how different my drafted cards are, against every pair of cards on the pitch.
 * Narrow (closer than two-thirds of pitch pairs) suggests a swap: the most redundant pick out, the pitch card
 * furthest from the other two in.
 */
export async function updateSpread(run: RunV2): Promise<void> {
  const team = run.drafted.map((id) => find(run, id)).filter((i): i is IdeaCard => Boolean(i));
  if (team.length < 2) {
    run.spread = undefined;
    return;
  }
  const pool = onPitch(run);
  for (const t of team) if (!pool.includes(t)) pool.push(t);
  const emb = await embedTexts(pool.map(ideaText));
  const at = new Map(pool.map((i, k) => [i.id, k]));
  const d = (a: IdeaCard, b: IdeaCard) => cosineDistance(emb.vectors[at.get(a.id)!], emb.vectors[at.get(b.id)!]);
  const pairs: number[] = [];
  for (let a = 0; a < pool.length; a++) for (let b = a + 1; b < pool.length; b++) pairs.push(d(pool[a], pool[b]));
  const meanOf = (xs: IdeaCard[]) => {
    let s = 0;
    let n = 0;
    for (let a = 0; a < xs.length; a++) for (let b = a + 1; b < xs.length; b++) (s += d(xs[a], xs[b])), n++;
    return n ? s / n : 0;
  };
  const meanDist = meanOf(team);
  const pct = pairs.filter((x) => x < meanDist).length / (pairs.length || 1);
  const level: Spread["level"] = pct < 1 / 3 ? "narrow" : pct > 2 / 3 ? "wide" : "some";
  let suggestion: Spread["suggestion"];
  if (level === "narrow" && team.length === DRAFT_SIZE) {
    const out = [...team].sort((a, b) => team.reduce((s, x) => s + d(a, x), 0) - team.reduce((s, x) => s + d(b, x), 0))[0];
    const rest = team.filter((x) => x !== out);
    let best: IdeaCard | undefined;
    let bestMean = meanDist;
    for (const c of pool) {
      if (run.drafted.includes(c.id)) continue;
      const m = meanOf([...rest, c]);
      if (m > bestMean) [best, bestMean] = [c, m];
    }
    if (best) suggestion = { out: out.id, in: best.id };
  }
  run.spread = { level, meanDist, method: emb.method, ...(suggestion ? { suggestion } : {}) };
}

// ---------------------------------------------------------------- Round 5: the reference sheet

export async function buildSheet(run: RunV2): Promise<RunV2> {
  needPitch(run);
  const id = run.finalPick;
  if (!id || !run.drafted.includes(id)) throw new GateError("Pick your final card first.");
  const idea = find(run, id)!;
  const sc = run.scouting[id];
  if (!sc?.takes.length) throw new GateError("Let the scouts see it first.");
  if (sc.lit.status === "offline") {
    // one more try at the literature check; if it answers now, Reviewer 2 looks again so the sheet and scout agree
    const { lit } = await literature(run, idea);
    if (lit.status !== "offline") {
      sc.lit = lit;
      await scout(run, idea);
    }
  }
  const scNow = run.scouting[id] ?? sc;
  const label = run.measure?.points[id]?.label ?? "Fresh";
  const lane = laneFor(run);
  const res = await ask<SheetOut>({
    step: "5 Reference sheet",
    lane,
    prompt: loadPrompt("sheet", {
      player: playerText(run.player),
      idea: `Title: ${idea.title}\nQuestion: ${idea.question}${idea.whyNew ? `\nWhy it's new: ${idea.whyNew}` : ""}`,
      label,
      labelMeaning: LABEL_MEANING[label],
      works: scNow.lit.status === "offline" ? "The search could not be run (no literature API answered)." : worksText(scNow.lit.works),
      scouts: scNow.takes.map((t) => `- ${SCOUTS.find((s) => s.id === t.scout)!.name}: ${t.meter ?? "not checked"}. ${t.line}`).join("\n"),
      weeks: run.player.weeks,
      data: run.player.data.join(", ") || "not given",
    }),
    schema: SheetOutSchema,
    purpose: "ideas",
    maxTokens: 6000,
    mock: () => mockSheet(run, idea),
  });
  logChat(run, res.entry, "player card + the final pick (title, question, why it's new) + its label + literature-search works + scout lines", false);
  if (res.fellBack) {
    run.notices.push("The model call failed, so the reference sheet was not written. Try again (details in the chatlog).");
    return run;
  }
  const o = res.data;
  const list = (xs: string[], n: number) => xs.map((x) => x.trim().slice(0, 300)).filter(Boolean).slice(0, n);
  run.sheet = {
    ideaId: id,
    lane: lane.id,
    at: now(),
    closestNote: o.closestNote.slice(0, 400),
    dataExists: list(o.dataExists, 4),
    dataCollect: list(o.dataCollect, 3),
    method: o.method.slice(0, 600),
    identification: o.identification.slice(0, 600),
    steps: list(o.steps, 3),
    risk: o.risk.slice(0, 300),
    riskTest: o.riskTest.slice(0, 300),
    supervisorQuestions: list(o.supervisorQuestions, 3),
  };
  change(run, `Built the reference sheet for ${idea.code}`, `${label}; ${scNow.lit.status === "ok" ? `${scNow.lit.works.length} works from the literature search` : scNow.lit.status === "empty" ? "the literature search found nothing close" : "literature not checked (no API answered)"}`);
  return run;
}

/** Sample sheet, written from the idea's cards and the player card. Names no paper and no specific dataset. */
export function mockSheet(run: RunV2, idea: IdeaCard): SheetOut {
  const c = cardsOf(idea.builtFromTitles);
  const setting: DeckCard = c.setting ?? settingFor(`${idea.title} ${idea.question}`) ?? rawCard("setting", "Singapore handball")!;
  const method: DeckCard = c.method ?? rawCard("method", run.player.data.includes("video") ? "Hand-coded video" : "Before and after")!;
  const short = setting.short ?? setting.title;
  const lit = run.scouting[idea.id]?.lit;
  const top = lit?.works[0];
  const closeR2 = run.scouting[idea.id]?.takes.find((t) => t.scout === "reviewer2")?.meter;
  const closestNote = !lit || lit.status === "offline"
    ? "The literature search could not be run, so how close existing work is remains unknown. Run it before the supervisor meeting."
    : !top
      ? `The search found nothing close for "${lit.query}". Try a broader search, for example the sport and the outcome alone.`
      : closeR2 === "low"
        ? `The closest work found, "${top.title}" (${top.year ?? "n.d."}), covers similar ground: read it first and say exactly what this adds.`
        : `The closest work found, "${top.title}" (${top.year ?? "n.d."}), is on a related topic, but not this question in ${short}.`;
  return {
    closestNote,
    dataExists: setting.data ?? ["Published results for the competition"],
    dataCollect: [setting.collect ?? "The events the published records leave out, coded by hand."],
    method: `${cap(method.phrase ?? method.title)}, in ${setting.phrase ?? setting.title}. ${method.text}`,
    identification: method.how ?? "Say what you compare with what, and why nothing else changed at the same time.",
    steps: [
      lit?.status === "offline" ? "Run the literature search again and read the closest works it returns." : `Read the ${lit?.works.length || "few"} closest works listed here and write one line on what each already answers.`,
      `Secure the data: ${lowerFirst((setting.data ?? ["the published results"])[0])}. Write to whoever holds it this week.`,
      `Write a one-page list of the variables you need and try it on one match or one season of ${short}.`,
    ],
    risk: method.risk ?? "Too few events to answer the question in time.",
    riskTest: method.riskTest ?? "Count the events in one match or season in week one and see whether it adds up.",
    supervisorQuestions: [
      `Is ${short} a setting the department will accept, or should I test the idea somewhere better known first?`,
      `Is "${lowerFirst(method.title)}" the right design here, or is there a cleaner comparison I'm missing?`,
      top
        ? `Which of the closest works should I treat as the paper to beat?`
        : lit?.status === "empty"
          ? `Where else should I search, since six literature databases found nothing close?`
          : `The literature check could not run: which existing work do you expect is closest?`,
    ],
  };
}

// ---------------------------------------------------------------- the finished example night

/** A whole night on scripted data, so a first-time user sees where it ends. My essay ideas are copied unchanged. */
export async function sampleNight(): Promise<RunV2> {
  let run = createRun();
  run.sample = true;
  run.mode = "mock";
  run.lanes = ["mock"];
  run = updatePlayer(run, SAMPLE_PLAYER);
  run = confirmPlayer(run);
  run = await dealDeck(run);
  run = await makeIdeas(run);
  run = await goStranger(run);
  run = loadEssayIdeas(run);
  run = await measure(run);
  run = confirmPitch(run);
  const pts = run.measure!.points;
  const ai = run.ideas.filter((i) => i.source === "ai-draftday" && pts[i.id]).sort((a, b) => pts[b.id].z - pts[a.id].z);
  const h1 = run.ideas.find((i) => i.source === "human" && i.code === "H1" && pts[i.id]);
  const picks = [...new Set([ai[0], ai[Math.floor(ai.length / 2)], h1 ?? ai[1]].filter((i): i is IdeaCard => Boolean(i)))];
  for (const i of picks) run = await draftCard(run, i.id);
  run = setFinalPick(run, run.drafted[0]);
  run = await buildSheet(run);
  return run;
}
