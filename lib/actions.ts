// Dispatch table for POST /api/run. Kept separate from the route so tests can call it.
import * as E from "./engine.ts";
import { activeVersions } from "./prompts.ts";
import { resolveRun, saveRun } from "./store.ts";
import type { Run } from "./types.ts";

type P = Record<string, unknown>;

/** New ideas get a σ straight away once the mean exists. */
async function refresh(run: Run): Promise<Run> {
  return run.novelty || E.hasBaseline(run) ? E.computeNovelty(run) : run;
}
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A change to prompts/active.json shows up in the iteration log on the next click. */
function trackPrompts(run: Run): Run {
  try {
    return E.trackPromptVersions(run, activeVersions());
  } catch {
    return run; // prompts folder unreadable: nothing to compare
  }
}

const ACTIONS: Record<string, (run: Run, p: P) => Run | Promise<Run>> = {
  updateBrief: (r, p) => E.updateBrief(r, (p.brief || {}) as Partial<Run["brief"]>),
  loadSampleBrief: (r) => E.loadSampleBrief(r),
  confirmBrief: (r) => E.confirmBrief(r),
  reopenBrief: (r) => E.reopenBrief(r),
  dealCards: (r) => E.dealCards(r),
  customCard: (r, p) => E.customCard(r, { family: str(p.family), title: str(p.title), prompt: str(p.prompt) }),
  pickCard: (r, p) => E.pickCard(r, str(p.cardId)),
  addHumanIdea: (r, p) => refresh(E.addHumanIdea(r, { title: str(p.title), question: str(p.question), trigger: str(p.trigger) })),
  setQuestion: (r, p) => refresh(E.setQuestion(r, str(p.ideaId), str(p.question))),
  pasteBaseline: (r, p) => refresh(E.pasteBaseline(r, { text: str(p.text), label: str(p.label) || undefined, inBaseline: p.inBaseline !== false })),
  runBaseline: (r) => E.runBaseline(r),
  generateProspects: (r) => E.generateProspects(r),
  computeNovelty: (r) => E.rescore(r), // my "Recompute σ" click: logged as an iteration
  toggleKeep: (r, p) => E.toggleKeep(r, str(p.ideaId)),
  confirmKeep: (r) => E.confirmKeep(r),
  reopenProspects: (r) => E.reopenProspects(r),
  draftProposals: (r) => E.draftProposals(r),
  editProposal: (r, p) => E.editProposal(r, str(p.ideaId), (p.fields || {}) as P),
  judge: (r, p) => E.judge(r, str(p.ideaId)),
  decide: (r, p) => E.decide(r, str(p.ideaId), p.kind === "override" ? "override" : "accept", str(p.reason)),
  makePlan: (r, p) => E.makePlan(r, str(p.ideaId)),
  verifySource: (r, p) => E.verifySource(r, str(p.openalexId), Boolean(p.checked)),
  addIteration: (r, p) => E.addIteration(r, { what: str(p.what), why: str(p.why), effect: str(p.effect) }),
  editIteration: (r, p) => E.editIteration(r, Number(p.index), { what: p.what as string, why: p.why as string, effect: p.effect as string }),
  dismissNotices: (r) => ((r.notices = []), r),
};

export interface ActionResult {
  status: number;
  body: { run?: Run; error?: string; maxStep?: number };
}

export async function runAction(body: { action?: string; runId?: string; snapshot?: Run; payload?: P }): Promise<ActionResult> {
  const action = body.action || "";
  if (action === "create") {
    const run = saveRun(trackPrompts(E.createRun()));
    return { status: 200, body: { run, maxStep: E.maxStep(run) } };
  }
  const fn = ACTIONS[action];
  if (!fn) return { status: 400, body: { error: `Unknown action: ${action}` } };
  const run = resolveRun(body.runId, body.snapshot);
  if (!run) return { status: 404, body: { error: "Run not found. Start a new run." } };
  try {
    const next = trackPrompts(await fn(run, body.payload || {}));
    saveRun(next);
    return { status: 200, body: { run: next, maxStep: E.maxStep(next) } };
  } catch (err) {
    if (err instanceof E.GateError) return { status: 409, body: { error: err.message } };
    console.error("[draft-day] action failed:", action, err instanceof Error ? err.message : err);
    return { status: 500, body: { error: "Something went wrong on the server. The run is unchanged." } };
  }
}
