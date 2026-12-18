// Which rounds the gates open. Pure, so the browser and the server agree.
import type { PlayerCard, RunV2 } from "./types.ts";

export function maxRound(run: RunV2): number {
  if (!run.player.confirmedAt) return 1;
  if (!run.ideas.some((i) => i.source === "ai-draftday")) return 2;
  if (!run.pitchConfirmedAt) return 3;
  if (!run.sheet || run.sheet.ideaId !== run.finalPick) return 4;
  return 5;
}

/** The seed is what bugs me, in my words, with the sport. If either changes after the map is drawn, the map is stale. */
export const seedKeyOf = (p: PlayerCard) => `${p.sport.trim().toLowerCase()}|${p.bug.trim().toLowerCase()}`;
export const mapIsFresh = (run: RunV2) => Boolean(run.branches && run.branches.seedKey === seedKeyOf(run.player));
/** True once I have clicked through the map (or skipped it) for the card as it is now. */
export const mapIsConfirmed = (run: RunV2) => mapIsFresh(run) && Boolean(run.branches?.confirmedAt);
