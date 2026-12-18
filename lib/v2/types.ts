// Draft Day v2: "draft night in five rounds". Data shapes and zod schemas for every model output.
// Kept apart from v1 (lib/types.ts) so v1 runs saved in a browser never meet v2 code.
import { z } from "zod";
import type { ChatEntry, LitWork } from "../types.ts";

export type Source = "human" | "ai-plain" | "ai-draftday"; // never relabelled
export type CardType = "question" | "setting" | "method" | "wildcard";
export const CARD_TYPES: CardType[] = ["question", "setting", "method", "wildcard"];
export type DataAccess = "none" | "video" | "public" | "club";
export type Weeks = 4 | 8 | 12;
export type Round = 1 | 2 | 3 | 4 | 5;

/** Round 1: the player card. */
export interface PlayerCard {
  sport: string; // sport and role, e.g. "handball, former goalkeeper"
  place: string; // where you play
  data: DataAccess[];
  methods: string;
  bug: string; // one thing that bugs you about the sport (my words)
  weeks: Weeks;
  confirmedAt?: string;
}

/**
 * Round 2: a card in the deck. `reach` is how far from the usual papers it pushes
 * (0 = home ground, 3 = far away), used by Go stranger / Back to sensible.
 * Question cards hold a phrase with {moment}, {outcome} and {setting} slots that a setting card fills.
 */
export interface DeckCard {
  id: string;
  type: CardType;
  title: string; // shown big on the card
  text: string; // one line on the card
  reach: 0 | 1 | 2 | 3;
  // mock composition only (live models write the idea from title + text)
  phrase?: string;
  moment?: string;
  outcome?: string;
  short?: string;
  obvious?: string; // setting: the obvious paper people write about it
  data?: string[]; // setting: what data usually exists (sample sheet only; never a citation)
  collect?: string; // setting: what I would have to collect myself
  how?: string; // method: identification in plain words
  risk?: string; // method: the usual way it breaks
  riskTest?: string; // method: how to test that early
}

export interface Hand {
  question: string;
  setting: string;
  method: string;
  wildcard: string | null; // optional: "play a wildcard"
}

export interface IdeaCard {
  id: string;
  code: string; // H1…, A1…, D1…
  source: Source;
  lane: string; // "me", "mock", "claude:<model>", "hf:<model>"
  title: string;
  question: string; // one research question in plain English
  method?: string; // how it would be answered: design, comparison and data in one line (mine: typed by me, never generated; "" or absent = not stated)
  whyNew: string; // why it is not the obvious paper ("" for my seed ideas until I write it)
  builtFrom: string[]; // deck card ids: an idea's origin is always known, never reconstructed
  builtFromTitles: string[]; // the same cards by name, kept even if the deck is re-dealt
  level: number; // strangeness level it was dealt at (0 = normal, 1–3 = Go stranger, −1 = Back to sensible)
  dealt?: number; // which batch it came in
  scriptKey?: string; // mock mode: which hand-written idea it is
  mergedFrom?: string[]; // Round 4 combo: the codes of the two cards it was merged from (they stay unchanged)
  by?: VersionAuthor; // who wrote the current words (absent: "first"); "me" on a Draft Day card means I edited it by hand
  versions?: IdeaVersion[]; // earlier versions after a rework, oldest first (absent: never reworked)
  createdAt: string;
}

// ---------- Round 2, step 1: branching the seed ----------

/** The three ways a seed branches: other courts (sports, levels, places), other players (roles, people), distant fields. */
export type BranchGroup = "court" | "player" | "field";
export const BRANCH_GROUPS: BranchGroup[] = ["court", "player", "field"];
export const BRANCH_GROUP_NAME: Record<BranchGroup, string> = { court: "Other courts", player: "Other players", field: "Distant fields" };

/** One direction on the map. Written by a model (ai-draftday) or typed by me (human); never relabelled. */
export interface Branch {
  id: string;
  group: BranchGroup;
  title: string; // 2–4 words
  text: string; // one line
  source: "ai-draftday" | "human";
}

/** The map: my seed (the thing that bugs me, in my words) and the directions drawn from it. */
export interface BranchMap {
  seed: string; // my words, copied from the player card, never rewritten
  seedSport: string;
  seedKey: string; // sport + seed at the time of drawing; if the card changes the map is stale
  items: Branch[];
  picked: string[]; // direction ids the deck is dealt from
  lane: string;
  at: string;
  confirmedAt?: string; // my click: the deck may be dealt
  skipped?: boolean; // I dealt from my card alone, without a map
}

// ---------- Round 4: the draft ----------

export type Meter = "low" | "medium" | "high";
export const METERS: Meter[] = ["low", "medium", "high"];
export type ScoutId = "methodologist" | "dataScout" | "coach" | "reviewer2";
export const SCOUT_IDS: ScoutId[] = ["methodologist", "dataScout", "coach", "reviewer2"];

/** One scout's reaction to one pick, asked twice. "Unstable" means the two meters differ. */
export interface ScoutTake {
  scout: ScoutId;
  meter: Meter | null; // null: could not judge (Reviewer 2 with no literature check)
  line: string;
  meter2: Meter | null;
  line2: string;
  unstable: boolean;
}

export interface LitCheck {
  status: "ok" | "offline" | "empty"; // offline ≠ empty: "could not check" is never shown as "nothing close"
  query: string;
  url: string;
  works: LitWork[]; // the closest three, each returned by a literature API in this session (w.source names it)
  sources?: { source: string; status: "ok" | "offline" | "empty"; n: number; error?: string }[]; // what each API said
  error?: string;
}

export interface Scouting {
  ideaId: string;
  takes: ScoutTake[];
  lit: LitCheck;
  lane: string;
  at: string;
  saw?: "title+question+method"; // what the scouts were shown (absent: scouted before 18 Dec, title and question only)
  v?: number; // which version of the idea was judged (absent: version 1); a late reply for an older version is dropped
  shown?: string; // exactly what the scouts were told about the idea (blindIdea)
  context?: string; // exactly what they were told about the researcher (scoutContext)
}

/** Who wrote a version's words. "first": as the card was first made (its source says who); "me": typed by me; "model": a Draft Day rework. */
export type VersionAuthor = "first" | "me" | "model";

/**
 * One earlier version of an idea, kept side by side with the current one after a rework (18 Dec). The current version
 * is the idea card itself plus run.scouting; every earlier one is frozen here with what the scouts made of it.
 * The idea keeps its code and its source: a rework never relabels it.
 */
export interface IdeaVersion {
  v: number;
  title: string;
  question: string;
  method: string;
  whyNew: string;
  by: VersionAuthor;
  brief: string; // my player card at the time (playerText), to see whether it changed between versions
  ratings: { topic?: Label; question?: Label; noMethod?: boolean };
  scouting?: Scouting; // what the scouts said about this version (absent: it was changed before they reported)
  at: string; // when this version was replaced
}

/** A rework flag: scout meters rose between two versions. "noise": the scouts saw exactly the same thing. "brief": the words changed, my player card did not. */
export interface ReworkFlag {
  kind: "noise" | "brief";
  scouts: ScoutId[]; // the scouts whose meters rose
}

export interface Spread {
  level: "narrow" | "some" | "wide";
  meanDist: number;
  method: "embeddings" | "tfidf";
  suggestion?: { out: string; in: string }; // idea ids: swap this drafted card for that pitch card
}

// ---------- Round 5: the reference sheet ----------

export interface Sheet {
  ideaId: string;
  lane: string;
  at: string;
  closestNote: string; // how it differs from the closest works (model or composer text; no citations)
  dataExists: string[];
  dataCollect: string[];
  method: string;
  identification: string;
  steps: string[]; // first three steps for the next two weeks
  risk: string;
  riskTest: string;
  supervisorQuestions: string[];
  // sheet.v3 onwards (sheets built before 15 Dec lack them)
  expected?: string;
  nullResult?: string;
  milestones?: string[];
  ethics?: string[];
  searchTerms?: string[]; // suggested by the model: search phrases, never sources
}

export type Label = "Crowded" | "Familiar" | "Fresh" | "Rare" | "Uncharted";
export const LABELS: Label[] = ["Crowded", "Familiar", "Fresh", "Rare", "Uncharted"];

export interface Placement {
  dist: number;
  z: number; // under the hood only; the screens show the label
  angle: number;
  label: Label;
  low?: boolean; // built from fewer than 12 words: the label is a rough guess
  noMethod?: boolean; // question rating only: the idea states no method, so it was rated on the question alone
  cuts?: number[]; // question rating only: set when the card was rated on its question alone (its own baseline cuts)
}

/** One rating: where ideas sit against "Everyone's pick", measured on one kind of text. */
export interface Rating {
  mu0: number;
  sigma0: number;
  cuts: number[];
  points: Record<string, Placement>;
}

export interface Measure {
  method: "embeddings" | "tfidf";
  model: string;
  note?: string;
  n: number; // ideas in "Everyone's pick"
  mu0: number;
  sigma0: number;
  cuts: number[]; // z cut-offs between the five labels (4 numbers)
  points: Record<string, Placement>; // the main rating: the question rating from 18 Dec (question + method), title + question before
  basis?: "question+method"; // absent: a night measured before 18 Dec, rated on title + question
  topic?: Rating; // the topic rating: the title alone, against the titles of Everyone's pick
  plainWithMethod?: number; // how many of Everyone's pick came with a method (0 on nights started before 18 Dec)
  questionOnly?: { mu0: number; sigma0: number; cuts: number[] }; // the baseline for cards rated on their question alone
  computedAt: string;
}

export interface ChatEntryV2 extends ChatEntry {
  context: string; // exactly which user context went into the call ("none" for Everyone's pick)
}

export interface LogEntry {
  at: string;
  what: string; // written by Draft Day
  why: string; // mine; starts empty
  effect: string;
}

export interface RunV2 {
  version: 2;
  id: string;
  createdAt: string;
  updatedAt: string;
  mode: "mock" | "live";
  lanes: string[];
  player: PlayerCard;
  deck: DeckCard[];
  deals: number;
  branches?: BranchMap; // the divergence map drawn after Round 1, before the deck is dealt
  hand?: Hand;
  locked: CardType[];
  level: number; // current strangeness: −1 (sensible) … 3
  strangerUsed: number; // Go stranger presses (max 3)
  batches: number;
  ideas: IdeaCard[];
  measure?: Measure;
  echoes?: Record<string, string>; // AI idea id → the code of my idea it sits very close to
  pitchConfirmedAt?: string;
  drafted: string[]; // Round 4: idea ids in my team (max 3)
  scouting: Record<string, Scouting>; // Round 4: by idea id
  literature: Record<string, LitWork[]>; // every OpenAlex work returned in this session, by idea id
  spread?: Spread;
  finalPick?: string;
  sheet?: Sheet;
  sample?: boolean; // the finished example night: always scripted, whatever keys exist
  chatlog: ChatEntryV2[];
  log: LogEntry[];
  notices: string[];
  rev?: number; // bumped on every server save; the newer of the server and browser copies wins
}

// ---------- model output schemas ----------

const CardOut = z.object({ title: z.string(), text: z.string(), reach: z.number() });
export const DeckOutSchema = z.object({
  question: z.array(CardOut),
  setting: z.array(CardOut),
  method: z.array(CardOut),
  wildcard: z.array(CardOut),
});
export type DeckOut = z.infer<typeof DeckOutSchema>;

const BranchItemOut = z.object({ title: z.string(), text: z.string() });
export const BranchOutSchema = z.object({ court: z.array(BranchItemOut), player: z.array(BranchItemOut), field: z.array(BranchItemOut) });
export type BranchOut = z.infer<typeof BranchOutSchema>;

export const IdeasOutSchema = z.object({
  ideas: z.array(z.object({ combo: z.number(), title: z.string(), question: z.string(), method: z.string().default(""), whyNew: z.string() })),
});
export type IdeasOut = z.infer<typeof IdeasOutSchema>;

export const ScoutOutSchema = z.object({ meter: z.enum(["low", "medium", "high"]), line: z.string() });
export type ScoutOut = z.infer<typeof ScoutOutSchema>;

export const MergeOutSchema = z.object({ title: z.string(), question: z.string(), method: z.string().default(""), whyNew: z.string() });
/** A Draft Day rework of its own card from the scouts' notes: the same four fields. */
export const ReworkOutSchema = MergeOutSchema;

/** Everyone's pick from baseline.v2: the same plain prompt, each idea with a one-line method. */
export const BaselineV2OutSchema = z.object({
  ideas: z.array(z.object({ title: z.string(), question: z.string(), method: z.string().default("") })),
});
export type MergeOut = z.infer<typeof MergeOutSchema>;

export const SheetOutSchema = z.object({
  closestNote: z.string(),
  dataExists: z.array(z.string()),
  dataCollect: z.array(z.string()),
  method: z.string(),
  identification: z.string(),
  steps: z.array(z.string()),
  risk: z.string(),
  riskTest: z.string(),
  supervisorQuestions: z.array(z.string()),
  // v3 fields default to empty, so a reply that skips one still gives a sheet
  expected: z.string().default(""),
  nullResult: z.string().default(""),
  milestones: z.array(z.string()).default([]),
  ethics: z.array(z.string()).default([]),
  searchTerms: z.array(z.string()).default([]),
});
export type SheetOut = z.infer<typeof SheetOutSchema>;
