// Draft Day v2: save a whole draft night to a JSON file and open it again later.
// The file is the night exactly as the browser holds it: ideas keep their source labels, literature keeps the API
// each work came from. No keys are ever in a run, so none can end up in the file.
import type { RunV2 } from "./types.ts";

const KIND = "draft-day-night";
const SOURCES = new Set(["human", "ai-plain", "ai-draftday"]);
const MAX_FILE = 25_000_000; // a full live night is a few hundred KB; anything far bigger is not a night file

export interface NightFile {
  kind: typeof KIND;
  version: 2;
  savedAt: string;
  run: RunV2;
}

export function nightFileName(run: RunV2, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  const pick = run.finalPick ? run.ideas.find((i) => i.id === run.finalPick)?.code : undefined;
  return `draft-day-night-${day}${pick ? `-${pick}` : ""}${run.sample ? "-sample" : ""}.json`;
}

export function toNightFile(run: RunV2, now = new Date()): string {
  const file: NightFile = { kind: KIND, version: 2, savedAt: now.toISOString(), run };
  return JSON.stringify(file, null, 2);
}

/**
 * Read a saved night. Accepts the file written by toNightFile (or a bare run). On success the run's rev is lifted
 * above any copy a server may still hold, so the opened file is what the next action works on.
 */
export function readNightFile(text: string, now = Date.now()): { run: RunV2 } | { error: string } {
  if (text.length > MAX_FILE) return { error: "That file is too large to be a Draft Day night." };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "That file is not a Draft Day night (it is not JSON)." };
  }
  const obj = data as Partial<NightFile> & Partial<RunV2>;
  if (obj && typeof obj === "object" && "kind" in obj && obj.kind !== KIND) return { error: "That JSON file is not a Draft Day night." };
  const run = (obj?.kind === KIND ? obj.run : obj) as RunV2 | undefined;
  if (!run || typeof run !== "object" || run.version !== 2 || typeof run.id !== "string" || !run.id || !Array.isArray(run.ideas) || !run.player || typeof run.player !== "object")
    return { error: "That file is not a Draft Day v2 night." };
  for (const i of run.ideas)
    if (!i || typeof i.id !== "string" || typeof i.code !== "string" || !SOURCES.has(i.source as string))
      return { error: "That night has an idea without a valid source label, so it was not opened." };
  if (run.branches !== undefined) {
    const b = run.branches;
    if (!b || typeof b !== "object" || !Array.isArray(b.items)) return { error: "That night has a damaged direction map, so it was not opened." };
    for (const d of b.items)
      if (!d || typeof d.id !== "string" || !["court", "player", "field"].includes(d.group) || !["ai-draftday", "human"].includes(d.source as string))
        return { error: "That night has a direction without a valid source label, so it was not opened." };
    const known = new Set(b.items.map((d) => d.id));
    b.picked = Array.isArray(b.picked) ? b.picked.filter((id) => known.has(id)) : [];
    b.seed = typeof b.seed === "string" ? b.seed : "";
    b.seedSport = typeof b.seedSport === "string" ? b.seedSport : "";
  }
  // a method is text or nothing (nights saved before 18 Dec have none)
  for (const i of run.ideas) if (i.method !== undefined && typeof i.method !== "string") delete i.method;
  if (run.measure?.topic && (typeof run.measure.topic !== "object" || !run.measure.topic.points)) delete run.measure.topic;
  const ids = new Set(run.ideas.map((i) => i.id));
  run.deck = Array.isArray(run.deck) ? run.deck : [];
  run.locked = Array.isArray(run.locked) ? run.locked : [];
  run.lanes = Array.isArray(run.lanes) ? run.lanes : [];
  run.drafted = Array.isArray(run.drafted) ? run.drafted.filter((id) => ids.has(id)) : [];
  if (run.finalPick && !ids.has(run.finalPick)) delete run.finalPick;
  run.scouting = run.scouting && typeof run.scouting === "object" ? run.scouting : {};
  for (const [k, v] of Object.entries(run.scouting)) if (!v || !Array.isArray((v as { takes?: unknown }).takes)) delete run.scouting[k];
  run.literature = run.literature && typeof run.literature === "object" ? run.literature : {};
  run.chatlog = Array.isArray(run.chatlog) ? run.chatlog : [];
  run.log = Array.isArray(run.log) ? run.log : [];
  run.notices = Array.isArray(run.notices) ? run.notices : [];
  run.rev = Math.max(typeof run.rev === "number" ? run.rev : 0, now);
  return { run };
}
