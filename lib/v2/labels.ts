// The five plain-word labels that replace σ on screen. The distance and z stay under the hood.
import type { Label } from "./types.ts";

/**
 * Cut-offs (in z) between Crowded | Familiar | Fresh | Rare | Uncharted.
 *  - Crowded: inside the usual spread of "Everyone's pick" (z ≤ 1)
 *  - Familiar: up to the strangest idea a plain prompt gave (its maximum z)
 *  - Fresh / Rare / Uncharted: beyond that, in steps of `step`
 *
 * Word matching (TF-IDF) has a hard ceiling: an idea sharing no words with the plain-prompt ideas sits at
 * distance 1, i.e. z = (1 − μ₀)/σ₀ (about 3.7). Fixed steps would put Uncharted beyond that ceiling, so
 * under TF-IDF the three upper labels split the room between the strangest plain idea and the ceiling.
 */
export function cutsFor(plainZ: number[], opts: { method?: "embeddings" | "tfidf"; ceiling?: number; step?: number } = {}): number[] {
  const max = plainZ.length ? Math.max(...plainZ) : 2;
  const c2 = Math.max(1.25, max);
  if (opts.method === "tfidf" && opts.ceiling && opts.ceiling > c2) {
    const room = opts.ceiling - c2;
    return [1, c2, c2 + room / 3, c2 + (2 * room) / 3];
  }
  const step = opts.step ?? 1;
  return [1, c2, c2 + step, c2 + 2 * step];
}

export function labelFor(z: number, cuts: number[]): Label {
  if (z <= cuts[0]) return "Crowded";
  if (z <= cuts[1]) return "Familiar";
  if (z <= cuts[2]) return "Fresh";
  if (z <= cuts[3]) return "Rare";
  return "Uncharted";
}

export const LABEL_MEANING: Record<Label, string> = {
  Crowded: "What a plain prompt gives everyone",
  Familiar: "A known topic with a small twist",
  Fresh: "A new angle on a known topic",
  Rare: "An unusual combination",
  Uncharted: "Far from anything common",
};
