// Which rounds the gates open. Pure, so the browser and the server agree.
import type { RunV2 } from "./types.ts";

export function maxRound(run: RunV2): number {
  if (!run.player.confirmedAt) return 1;
  if (!run.ideas.some((i) => i.source === "ai-draftday")) return 2;
  if (!run.pitchConfirmedAt) return 3;
  if (!run.sheet || run.sheet.ideaId !== run.finalPick) return 4;
  return 5;
}
