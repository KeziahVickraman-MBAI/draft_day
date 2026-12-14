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
  createdAt: string;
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
  pitchConfirmedAt?: string;
  drafted: string[]; // Round 4
  scouting: Record<string, unknown>; // Round 4 (not built yet)
  literature: Record<string, LitWork[]>; // Round 4/5
  chatlog: ChatEntryV2[];
  log: LogEntry[];
  notices: string[];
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
