// Dispatch table for POST /api/v2. Kept apart from the route so tests can call it.
import * as D from "./draft.ts";
import * as E from "./engine.ts";
import type { CardType, PlayerCard, RunV2 } from "./types.ts";

type P = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const card = (v: unknown) => (["question", "setting", "method", "wildcard"].includes(v as string) ? (v as CardType) : (() => { throw new E.GateError("Unknown card type."); })());

const ACTIONS: Record<string, (run: RunV2, p: P) => RunV2 | Promise<RunV2>> = {
  updatePlayer: (r, p) => E.updatePlayer(r, (p.player || {}) as Partial<PlayerCard>),
  loadSamplePlayer: (r) => E.updatePlayer(r, E.SAMPLE_PLAYER),
  confirmPlayer: (r) => E.confirmPlayer(r),
  reopenPlayer: (r) => E.reopenPlayer(r),
  dealDeck: (r) => E.dealDeck(r),
  toggleLock: (r, p) => E.toggleLock(r, card(p.type)),
  swapCard: (r, p) => E.swapCard(r, card(p.type)),
  playWildcard: (r, p) => E.playWildcard(r, p.on !== false),
  makeIdeas: (r) => E.makeIdeas(r),
  goStranger: (r) => E.goStranger(r),
  backToSensible: (r) => E.backToSensible(r),
  loadEssayIdeas: async (r) => E.measure(E.loadEssayIdeas(r)),
  addMyIdea: async (r, p) => E.measure(E.addMyIdea(r, { title: str(p.title), question: str(p.question), whyNew: str(p.whyNew) })),
  setMyQuestion: async (r, p) => E.measure(E.setMyQuestion(r, str(p.ideaId), str(p.question), typeof p.whyNew === "string" ? p.whyNew : undefined)),
  confirmPitch: (r) => E.confirmPitch(r),
  reopenPitch: (r) => E.reopenPitch(r),
  draftCard: (r, p) => D.draftCard(r, str(p.ideaId)),
  releaseCard: (r, p) => D.releaseCard(r, str(p.ideaId)),
  rescout: (r, p) => D.rescout(r, str(p.ideaId)),
  swapDraft: (r, p) => D.swapDraft(r, str(p.out), str(p.into)),
  mergeCards: (r, p) => D.mergeCards(r, str(p.a), str(p.b)),
  setFinalPick: (r, p) => D.setFinalPick(r, str(p.ideaId)),
  buildSheet: (r) => D.buildSheet(r),
  editLog: (r, p) => {
    const it = r.log[Number(p.index)];
    if (!it) throw new E.GateError("Unknown log row.");
    if (typeof p.why === "string") it.why = p.why.slice(0, 600);
    if (typeof p.effect === "string") it.effect = p.effect.slice(0, 600);
    return r;
  },
  dismissNotices: (r) => ((r.notices = []), r),
};

// server memory; the browser keeps a copy and sends it back if the server restarted
const g = globalThis as unknown as { __draftDayV2?: Map<string, RunV2> };
const runs: Map<string, RunV2> = g.__draftDayV2 ?? (g.__draftDayV2 = new Map());
export const clearRuns = () => runs.clear();

function resolve(id?: string, snapshot?: RunV2): RunV2 | undefined {
  if (id && runs.has(id)) return structuredClone(runs.get(id)!);
  if (snapshot?.version === 2 && snapshot.id && Array.isArray(snapshot.ideas)) return normalize(structuredClone(snapshot));
  return undefined;
}

/** Runs saved in a browser before Rounds 4–5 existed lack the new fields. */
function normalize(run: RunV2): RunV2 {
  run.drafted = Array.isArray(run.drafted) ? run.drafted : [];
  run.scouting = run.scouting && typeof run.scouting === "object" ? run.scouting : {};
  for (const [k, v] of Object.entries(run.scouting)) if (!v || !Array.isArray((v as { takes?: unknown }).takes)) delete run.scouting[k];
  run.literature = run.literature && typeof run.literature === "object" ? run.literature : {};
  return run;
}

export interface ActionResult {
  status: number;
  body: { run?: RunV2; error?: string; maxRound?: number };
}

export async function runAction(body: { action?: string; runId?: string; snapshot?: RunV2; payload?: P }): Promise<ActionResult> {
  const save = (run: RunV2) => {
    run.updatedAt = new Date().toISOString();
    runs.set(run.id, run);
    return { status: 200, body: { run, maxRound: E.maxRound(run) } };
  };
  if (body.action === "create") return save(E.createRun());
  if (body.action === "sampleNight") {
    try {
      return save(await D.sampleNight());
    } catch (err) {
      console.error("[draft-day v2] sample night failed:", err instanceof Error ? err.message : err);
      return { status: 500, body: { error: "Could not build the example night." } };
    }
  }
  const fn = ACTIONS[body.action || ""];
  if (!fn) return { status: 400, body: { error: `Unknown action: ${body.action}` } };
  const run = resolve(body.runId, body.snapshot);
  if (!run) return { status: 404, body: { error: "Run not found. Start a new night." } };
  try {
    return save(await fn(run, body.payload || {}));
  } catch (err) {
    if (err instanceof E.GateError) return { status: 409, body: { error: err.message } };
    console.error("[draft-day v2] action failed:", body.action, err instanceof Error ? err.message : err);
    return { status: 500, body: { error: "Something went wrong on the server. Your night is unchanged." } };
  }
}
