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
  whyNew: string; // why it is not the obvious paper ("" for my seed ideas until I write it)
  builtFrom: string[]; // deck card ids: an idea's origin is always known, never reconstructed
  builtFromTitles: string[]; // the same cards by name, kept even if the deck is re-dealt
  level: number; // strangeness level it was dealt at (0 = normal, 1–3 = Go stranger, −1 = Back to sensible)
  dealt?: number; // which batch it came in
  scriptKey?: string; // mock mode: which hand-written idea it is
  mergedFrom?: string[]; // Round 4 combo: the codes of the two cards it was merged from (they stay unchanged)
  createdAt: string;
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
}

export interface Measure {
  method: "embeddings" | "tfidf";
  model: string;
  note?: string;
  n: number; // ideas in "Everyone's pick"
  mu0: number;
  sigma0: number;
  cuts: number[]; // z cut-offs between the five labels (4 numbers)
  points: Record<string, Placement>;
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

export const IdeasOutSchema = z.object({
  ideas: z.array(z.object({ combo: z.number(), title: z.string(), question: z.string(), whyNew: z.string() })),
});
export type IdeasOut = z.infer<typeof IdeasOutSchema>;

export const ScoutOutSchema = z.object({ meter: z.enum(["low", "medium", "high"]), line: z.string() });
export type ScoutOut = z.infer<typeof ScoutOutSchema>;

export const MergeOutSchema = z.object({ title: z.string(), question: z.string(), whyNew: z.string() });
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
