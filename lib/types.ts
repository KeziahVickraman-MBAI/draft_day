// Draft Day data shapes. Pure types + zod schemas for every model output.
import { z } from "zod";

export type Source = "human" | "ai-plain" | "ai-draftday";
export type CardFamily = "borrow" | "flip" | "remove" | "move";
export type ScoutId = "methodologist" | "data" | "coach" | "reviewer2";
export type StepNo = 1 | 2 | 3 | 4 | 5 | 6;

export interface Brief {
  sport: string; // sport and my role in it
  data: string; // data I can reach
  methods: string; // methods I know
  question: string; // a question that bothers me
  limits: string; // deadline and limits
  confirmedAt?: string;
}

export interface Card {
  id: string;
  family: CardFamily;
  title: string;
  prompt: string;
  custom?: boolean;
}

export interface Idea {
  id: string;
  code: string; // H1, A1, P1 ...
  source: Source; // never relabelled
  lane: string; // "me", "mock", "claude:claude-opus-5-5", "hf:<model>", "chatgpt (pasted)"
  title: string;
  question: string;
  sport?: string;
  method?: string;
  data?: string;
  growsFrom?: string;
  trigger?: string;
  cardId?: string;
  baselineRun?: number; // for ai-plain: which of the N runs
  inBaseline?: boolean; // counts towards the centroid
  parked?: string; // reason, e.g. "marketing"
  createdAt: string;
}

export interface NoveltyPoint {
  dist: number;
  z: number;
  angle: number; // radians, from a 2-D PCA of the vectors around the centroid
  words?: number; // words in the scored text (title + question); under 12 = low confidence
}

export interface Novelty {
  method: "embeddings" | "tfidf";
  model: string;
  note?: string; // e.g. "embedding service unreachable, TF-IDF used"
  n: number; // baseline ideas
  mu0: number;
  sigma0: number;
  points: Record<string, NoveltyPoint>; // by idea id
  computedAt: string;
}

export interface Proposal {
  ideaId: string;
  question: string;
  data: string;
  identification: string;
  contribution: string;
  threat: string;
  editedByMe?: boolean;
  updatedAt: string;
}

export interface LitWork {
  openalexId: string; // unique id: https://openalex.org/W... (v2 also uses it for other APIs' stable URLs)
  source?: "OpenAlex" | "Semantic Scholar" | "Crossref" | "arXiv" | "Europe PMC" | "SportRxiv"; // which API returned it (v2)
  url?: string; // link to the work at that API
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  doi?: string;
  citedBy?: number;
  query: string;
  retrievedAt: string;
}

export interface ScoutReview {
  scout: ScoutId;
  score: number; // 1–10, or penalty 0–10 for reviewer2
  reason: string;
  change: string;
  question: string;
}

export interface Judgement {
  ideaId: string;
  round: number;
  reviews: ScoutReview[];
  closest: LitWork[]; // OpenAlex only
  literatureStatus: "ok" | "offline" | "empty";
  literatureQuery: string;
  total: number;
  at: string;
}

export interface Decision {
  ideaId: string;
  kind: "accept" | "override";
  reason: string;
  at: string;
}

export interface PlanWeek {
  week: number;
  task: string;
  pass: string;
  fail: string;
}

export interface Plan {
  ideaId: string;
  weeks: PlanWeek[];
  searchTerms: string[];
  literature: LitWork[];
  literatureStatus: "ok" | "offline" | "empty";
  verified: Record<string, boolean>; // openalexId -> checked by me
  at: string;
}

export interface ChatEntry {
  at: string;
  step: string;
  lane: string;
  model: string;
  settings: string; // temperature or effort, as actually sent
  promptVersion: string;
  system: string;
  prompt: string;
  response: string;
  mock: boolean;
  note?: string;
}

/** What kind of change an iteration row records. Auto rows are written by Draft Day; "manual" rows I typed. */
export type IterationKind = "prompt" | "card" | "brief" | "rescore" | "keep" | "decision" | "rework" | "manual";

export interface IterationEntry {
  at: string;
  what: string; // filled in by Draft Day for auto rows
  why: string; // always my own words; auto rows start empty
  effect: string;
  auto?: boolean;
  kind?: IterationKind;
}

export interface Run {
  id: string;
  createdAt: string;
  updatedAt: string;
  mode: "mock" | "live";
  lanes: string[];
  brief: Brief;
  cards: Card[];
  dealCount: number;
  chosenCardId?: string;
  ideas: Idea[];
  novelty?: Novelty;
  keptIds: string[];
  keptConfirmedAt?: string;
  proposals: Record<string, Proposal>;
  judgements: Judgement[];
  decisions: Record<string, Decision>;
  planIdeaId?: string;
  plan?: Plan;
  chatlog: ChatEntry[];
  iterations: IterationEntry[];
  notices: string[];
  promptVersions?: Record<string, string>; // active prompt files when last seen, to log version changes
  briefConfirmed?: Omit<Brief, "confirmedAt">; // the brief as last confirmed, to log edits
}

// ---------- model output schemas (zod) ----------

export const IdeaLineSchema = z.object({
  title: z.string(),
  question: z.string(),
});

export const BaselineOutSchema = z.object({ ideas: z.array(IdeaLineSchema) });
export type BaselineOut = z.infer<typeof BaselineOutSchema>;

export const CardsOutSchema = z.object({
  cards: z.array(
    z.object({
      family: z.enum(["borrow", "flip", "remove", "move"]),
      title: z.string(),
      prompt: z.string(),
    }),
  ),
});
export type CardsOut = z.infer<typeof CardsOutSchema>;

export const ProspectsOutSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string(),
      question: z.string(),
      sport: z.string(),
      method: z.string(),
      data: z.string(),
      growsFrom: z.string(),
    }),
  ),
});
export type ProspectsOut = z.infer<typeof ProspectsOutSchema>;

export const ProposalOutSchema = z.object({
  question: z.string(),
  data: z.string(),
  identification: z.string(),
  contribution: z.string(),
  threat: z.string(),
});
export type ProposalOut = z.infer<typeof ProposalOutSchema>;

export const ScoutOutSchema = z.object({
  score: z.number(),
  reason: z.string(),
  change: z.string(),
  question: z.string(),
});
export type ScoutOut = z.infer<typeof ScoutOutSchema>;

export const PlanOutSchema = z.object({
  weeks: z.array(
    z.object({ week: z.number(), task: z.string(), pass: z.string(), fail: z.string() }),
  ),
  searchTerms: z.array(z.string()),
});
export type PlanOut = z.infer<typeof PlanOutSchema>;
