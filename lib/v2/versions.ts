// Round 4 rework (18 Dec): every version of an idea, side by side, and a flag when the scouts' meters rise.
// Pure functions only (no engine import), so the engine, the draft and the screens can all use them.
//
// The flag, two kinds (my choice on 18 Dec, "show both"):
//  - noise: a meter rose although the scouts were shown exactly the same thing as last time (same title, question,
//    method and researcher facts; for Reviewer 2 also the same closest works). The rise cannot be improvement.
//  - brief: a meter rose, the words changed, but my player card did not. Not wrong, but worth a look: the new version
//    may promise data or methods the player card still doesn't have.
// A meter is compared per scout over both of its tries (low 1, medium 2, high 3, summed). A scout that could not judge
// in either version is "not comparable", never a rise or a fall. Scores are never summed across scouts.
import { blindIdea } from "./scouts.ts";
import type { IdeaCard, IdeaVersion, Meter, ReworkFlag, RunV2, ScoutId, Scouting } from "./types.ts";
import { SCOUT_IDS } from "./types.ts";

const now = () => new Date().toISOString();
const RANK: Record<Meter, number> = { low: 1, medium: 2, high: 3 };

/** The current version number of an idea: 1 until it is reworked. */
export const versionOf = (idea: Pick<IdeaCard, "versions">) => (idea.versions?.length ?? 0) + 1;

/**
 * Whether a scouting is about the card as it is now: the same version, and (when it stored them) the same three lines.
 * A verdict that arrives after the words changed, by a rework or a Round 3 edit, never lands on the new words.
 */
export const judgedNow = (sc: Pick<Scouting, "v" | "shown">, idea: IdeaCard) => (sc.v ?? 1) === versionOf(idea) && (!sc.shown || sc.shown === blindIdea(idea));

/** One version as the scouts would see it, whether frozen or current. */
export interface VersionView {
  v: number;
  title: string;
  question: string;
  method: string;
  whyNew: string;
  by: IdeaVersion["by"];
  brief: string;
  ratings: IdeaVersion["ratings"];
  scouting?: Scouting;
  current: boolean;
}

/** All versions of an idea, oldest first, the current one last. `brief` is my player card now (playerText). */
export function versionsOf(run: RunV2, idea: IdeaCard, brief: string): VersionView[] {
  const old: VersionView[] = (idea.versions ?? []).map((x) => ({ ...x, current: false }));
  const sc = run.scouting[idea.id];
  const q = run.measure?.points[idea.id];
  const t = run.measure?.topic?.points[idea.id];
  old.push({
    v: versionOf(idea),
    title: idea.title,
    question: idea.question,
    method: idea.method ?? "",
    whyNew: idea.whyNew,
    by: idea.by ?? "first",
    brief,
    ratings: { ...(t ? { topic: t.label } : {}), ...(q ? { question: q.label, ...(q.noMethod ? { noMethod: true } : {}) } : {}) },
    ...(sc?.takes.length ? { scouting: sc } : {}),
    current: true,
  });
  return old;
}

/**
 * Freeze the idea's current version (words, ratings, and the scouting if the scouts reported) before its words change
 * or it is judged again. The caller then changes the words and clears the scouting.
 */
export function archiveVersion(run: RunV2, idea: IdeaCard, brief: string): IdeaVersion {
  const view = versionsOf(run, idea, brief).at(-1)!;
  const frozen: IdeaVersion = {
    v: view.v,
    title: view.title,
    question: view.question,
    method: view.method,
    whyNew: view.whyNew,
    by: view.by,
    brief,
    ratings: view.ratings,
    ...(view.scouting ? { scouting: structuredClone(view.scouting) } : {}),
    at: now(),
  };
  idea.versions = [...(idea.versions ?? []), frozen];
  return frozen;
}

/** One scout's meters in two versions. */
export interface ScoutDelta {
  scout: ScoutId;
  before: number | null; // both tries summed (2–6), null if it could not judge
  after: number | null;
  change: "up" | "down" | "same" | "n/a";
}

const score = (sc: Scouting | undefined, id: ScoutId): number | null => {
  const t = sc?.takes.find((x) => x.scout === id);
  if (!t || !t.meter || !t.meter2) return null;
  return RANK[t.meter] + RANK[t.meter2];
};

export function scoutDeltas(before?: Scouting, after?: Scouting): ScoutDelta[] {
  return SCOUT_IDS.map((scout) => {
    const b = score(before, scout);
    const a = score(after, scout);
    const change = b === null || a === null ? "n/a" : a > b ? "up" : a < b ? "down" : "same";
    return { scout, before: b, after: a, change };
  });
}

/** What the scouts were shown: the stored text if there is one, else rebuilt from the words (scoutings before 18 Dec). */
const shownOf = (v: VersionView) => v.scouting?.shown ?? blindIdea(v);
const worksOf = (sc?: Scouting) => (sc?.lit.works ?? []).map((w) => w.title).join("|");

/** The flag for `cur` against an earlier judged version `prev`, or null when no meter rose (or my player card changed). */
export function reworkFlag(prev: VersionView, cur: VersionView): ReworkFlag | null {
  if (!prev.scouting || !cur.scouting) return null;
  const rose = scoutDeltas(prev.scouting, cur.scouting).filter((d) => d.change === "up").map((d) => d.scout);
  if (!rose.length) return null;
  const sameWords = shownOf(prev) === shownOf(cur);
  // the researcher facts the scouts saw; scoutings before 18 Dec did not store them, so fall back to the player card
  const sameFacts = prev.scouting.context && cur.scouting.context ? prev.scouting.context === cur.scouting.context : prev.brief === cur.brief;
  if (sameWords && sameFacts) {
    const sameWorks = worksOf(prev.scouting) === worksOf(cur.scouting);
    const noise = rose.filter((s) => s !== "reviewer2" || sameWorks);
    if (noise.length) return { kind: "noise", scouts: noise };
  }
  if (prev.brief === cur.brief) return { kind: "brief", scouts: rose };
  return null;
}

/** The latest earlier version the scouts reported on, to compare a version with. */
export function previousJudged(views: VersionView[], k: number): VersionView | undefined {
  for (let j = k - 1; j >= 0; j--) if (views[j].scouting) return views[j];
  return undefined;
}

/** What changed between two versions, in words, for the screen and the log. */
export function whatChanged(prev: VersionView, cur: VersionView): string[] {
  const out: string[] = [];
  if (prev.title !== cur.title) out.push("title");
  if (prev.question !== cur.question) out.push("question");
  if (prev.method !== cur.method) out.push("method");
  if (prev.whyNew !== cur.whyNew) out.push("why it's new");
  return out;
}

const SHORT: Record<ScoutId, string> = { methodologist: "Methodologist", dataScout: "Data Scout", coach: "Coach", reviewer2: "Reviewer 2" };
export const scoutShort = (id: ScoutId) => SHORT[id];

/** Plain-words flag text. */
export function flagText(f: ReworkFlag): string {
  const who = f.scouts.map(scoutShort).join(", ");
  return f.kind === "noise"
    ? `Same words, higher meter (${who}): the scouts were shown exactly what they saw last time, so this rise is noise, not improvement.`
    : `Higher meter (${who}) with the same player card: same weeks, data and methods. Check the new version doesn't promise data or methods you still don't have.`;
}

/** The log line once the scouts have reported on a reworked version. */
export function compareText(run: RunV2, idea: IdeaCard, brief: string): string {
  const views = versionsOf(run, idea, brief);
  const cur = views.at(-1)!;
  const prev = previousJudged(views, views.length - 1);
  if (!prev || !cur.scouting) return "";
  const moved = scoutDeltas(prev.scouting, cur.scouting)
    .filter((d) => d.change !== "same")
    .map((d) => `${SHORT[d.scout]} ${d.change === "n/a" ? "not comparable" : d.change}`);
  const changed = whatChanged(prev, cur);
  const f = reworkFlag(prev, cur);
  return [
    `Against v${prev.v}: ${changed.length ? `changed the ${changed.join(", ")}` : "same words"}`,
    moved.length ? moved.join(", ") : "no meter moved",
    prev.brief === cur.brief ? "player card unchanged" : "player card changed",
    f ? `Flag: ${f.kind === "noise" ? "same words, higher meter (noise)" : "higher meter, same player card"}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}
