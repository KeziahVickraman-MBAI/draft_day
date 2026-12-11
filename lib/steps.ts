// Pure step/gate helpers, safe to import in the browser.
import type { Judgement, Run, ScoutReview } from "./types.ts";

export const MAX_KEEP = 4;

export const STEPS = [
  { n: 1, name: "Brief", gate: "Confirm brief", phase: "Discover · Define" },
  { n: 2, name: "Explore", gate: "Pick card", phase: "Develop" },
  { n: 3, name: "Prospects", gate: "Keep up to 4", phase: "Develop" },
  { n: 4, name: "Proposal", gate: "Edit", phase: "Deliver" },
  { n: 5, name: "Scouts", gate: "Accept or override", phase: "Deliver" },
  { n: 6, name: "Plan", gate: "Verify sources", phase: "Deliver" },
] as const;

export function totalScore(reviews: ScoutReview[]): number {
  const get = (id: ScoutReview["scout"]) => reviews.find((r) => r.scout === id)?.score ?? 0;
  return get("methodologist") + get("data") + get("coach") - get("reviewer2");
}

export function latestJudgement(run: Run, ideaId: string): Judgement | undefined {
  const js = run.judgements.filter((j) => j.ideaId === ideaId);
  return js[js.length - 1];
}

/** Highest step the human gates allow. */
export function maxStep(run: Run): number {
  if (!run.brief.confirmedAt) return 1;
  if (!run.chosenCardId) return 2;
  if (!run.keptConfirmedAt) return 3;
  if (!run.keptIds.some((id) => run.proposals[id])) return 4;
  if (!Object.keys(run.decisions).length) return 5;
  return 6;
}
