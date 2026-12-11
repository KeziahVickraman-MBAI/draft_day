// The four scouts (report Figure 4). Each scores 1–10 against written anchors.
// Reviewer 2 instead subtracts 0–10 points.
import type { ScoutId } from "../lib/types.ts";

export interface ScoutDef {
  id: ScoutId;
  initial: string;
  name: string;
  lens: string;
  ask: string;
  anchors: { 1: string; 5: string; 10: string };
}

export const SCOUTS: ScoutDef[] = [
  {
    id: "methodologist",
    initial: "M",
    name: "The Methodologist",
    lens: "Rigour",
    ask: "Does the design identify the effect, or only a correlation?",
    anchors: {
      1: "Descriptive or correlational only; no comparison group, no source of variation.",
      5: "A plausible design (DiD, event study, matched comparison) with an untested key assumption.",
      10: "A clean source of exogenous variation, a stated identifying assumption, and a test of it.",
    },
  },
  {
    id: "data",
    initial: "D",
    name: "The Data Scout",
    lens: "Feasibility",
    ask: "Can this data be obtained in eight weeks, legally and cleanly? Enough events, or is the outcome too rare?",
    anchors: {
      1: "Data is private, unlicensed or does not exist, or the outcome is too rare to test.",
      5: "Data exists but needs access requests or heavy hand-coding; event counts are borderline.",
      10: "Public, licensed data in hand within a week, with plenty of events for the test.",
    },
  },
  {
    id: "coach",
    initial: "C",
    name: "The Coach",
    lens: "Usefulness",
    ask: "Would a coach or federation decide anything differently?",
    anchors: {
      1: "Interesting to academics only; no decision changes.",
      5: "Informs a decision indirectly (selection, scheduling) but not on match day.",
      10: "A coach, referee body or federation would change a concrete decision next season.",
    },
  },
  {
    id: "reviewer2",
    initial: "R2",
    name: "Reviewer 2",
    lens: "Contrarian · novelty",
    ask: "Has this been done? Takes points off the obvious.",
    anchors: {
      1: "Penalty 0: nothing close in the five nearest works and the idea sits ≥ 3σ from the mean.",
      5: "Penalty 4–6: close cousins exist, or the idea sits 1–2σ from the mean.",
      10: "Penalty 10: the five nearest works already answer it, or it is the obvious paper.",
    },
  },
];

export const SCOUT_BY_ID = Object.fromEntries(SCOUTS.map((s) => [s.id, s])) as Record<ScoutId, ScoutDef>;

/** Reviewer 2 must subtract something if novelty < 1σ. Clamp to 0–10. */
export function enforcePenalty(penalty: number, z: number | undefined): number {
  let p = Math.round(Number.isFinite(penalty) ? penalty : 5);
  p = Math.max(0, Math.min(10, p));
  if (z === undefined || z < 1) p = Math.max(1, p);
  return p;
}

export function clampScore(score: number): number {
  const s = Math.round(Number.isFinite(score) ? score : 5);
  return Math.max(1, Math.min(10, s));
}
