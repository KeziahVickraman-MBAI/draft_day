// Novelty index: how far an idea sits from "the mean" (the plain-prompt baseline), in σ.
//   c  = mean of baseline vectors
//   μ₀, σ₀ = mean and SD of baseline cosine distances to c
//   z(x) = (dist(x, c) − μ₀) / σ₀
// Pure functions only, shared by the server, the charts and the tests.

export type Vec = number[];

// Every idea is scored on the same two fields: its title plus a one-sentence research question.
// A short title alone sits far from everything simply because it shares few words with anything,
// so a human idea without its own question is not scored, and short texts are flagged.
export const LOW_CONFIDENCE_WORDS = 12;

type Scorable = { title: string; question: string; source?: string };

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** True when the question is missing or only repeats the title. */
export function needsQuestion(idea: Scorable): boolean {
  if (idea.source !== "human") return false;
  const q = squash(idea.question || "");
  return !q || q === squash(idea.title);
}

export function ideaText(idea: Scorable): string {
  const q = (idea.question || "").trim();
  return q && squash(q) !== squash(idea.title) ? `${idea.title}. ${q}` : idea.title;
}

// v2 (18 Dec) rates two things separately, each against the same kind of text from the plain-prompt ideas:
//   topic    = the title alone
//   question = the research question plus the method, without the title
// ideaText above stays as it is: v1, echoes, the spread meter and the literature thresholds were calibrated on it.
export const topicText = (idea: { title: string }) => idea.title.trim();

export function questionText(idea: Scorable & { method?: string }): string {
  const q = (idea.question || "").trim();
  const m = (idea.method || "").trim();
  return [q || idea.title.trim(), m].filter(Boolean).join(" ");
}

/** The research question alone (the title if there is none): how a card without a method, and the baseline it meets, are rated. */
export function questionOnlyText(idea: Scorable): string {
  return (idea.question || "").trim() || idea.title.trim();
}

const words = (s: string) => s.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
export const lowConfidenceQuestion = (idea: Scorable & { method?: string }, withMethod = true) => words(withMethod ? questionText(idea) : questionOnlyText(idea)) < LOW_CONFIDENCE_WORDS;

export function wordCount(idea: Scorable): number {
  return ideaText(idea).split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).length;
}

export const lowConfidence = (idea: Scorable) => wordCount(idea) < LOW_CONFIDENCE_WORDS;

export function norm(v: Vec): number {
  let s = 0;
  for (const x of v) s += x * x;
  return Math.sqrt(s);
}

export function normalize(v: Vec): Vec {
  const n = norm(v);
  return n === 0 ? v.slice() : v.map((x) => x / n);
}

export function dot(a: Vec, b: Vec): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function cosineDistance(a: Vec, b: Vec): number {
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 1;
  return 1 - dot(a, b) / (na * nb);
}

export function centroid(vectors: Vec[]): Vec {
  if (vectors.length === 0) throw new Error("centroid of empty set");
  const d = vectors[0].length;
  const c = new Array<number>(d).fill(0);
  for (const v of vectors) {
    const u = normalize(v);
    for (let i = 0; i < d; i++) c[i] += u[i];
  }
  return c.map((x) => x / vectors.length);
}

export function meanSd(xs: number[]): { mean: number; sd: number } {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  // sample SD (n − 1) when possible
  const v = n > 1 ? xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : 0;
  return { mean, sd: Math.sqrt(v) };
}

export interface NoveltyStats {
  mu0: number;
  sigma0: number;
  dists: number[]; // for all vectors, same order as input
  z: number[];
  angle: number[];
}

/**
 * vectors: one per idea; isBaseline[i] marks the ideas that define the mean.
 */
export function computeNovelty(vectors: Vec[], isBaseline: boolean[]): NoveltyStats {
  const base = vectors.filter((_, i) => isBaseline[i]);
  if (base.length < 2) throw new Error("need at least 2 baseline ideas to compute σ");
  const c = centroid(base);
  const dists = vectors.map((v) => cosineDistance(v, c));
  const baseD = dists.filter((_, i) => isBaseline[i]);
  const { mean: mu0, sd } = meanSd(baseD);
  const sigma0 = sd > 1e-9 ? sd : 1e-9;
  const z = dists.map((d) => (d - mu0) / sigma0);
  const angle = pcaAngles(vectors.map(normalize), c);
  return { mu0, sigma0, dists, z, angle };
}

// ---------- 2-D direction for the court chart (PCA of residuals around c) ----------

function powerIteration(rows: Vec[], deflate: Vec | null, seed: number): Vec {
  const d = rows[0].length;
  let v = new Array<number>(d).fill(0).map((_, i) => Math.sin(i * 12.9898 + seed * 78.233) + 0.01);
  for (let it = 0; it < 60; it++) {
    // w = Xᵀ X v
    const xv = rows.map((r) => dot(r, v));
    const w = new Array<number>(d).fill(0);
    rows.forEach((r, k) => {
      for (let i = 0; i < d; i++) w[i] += r[i] * xv[k];
    });
    if (deflate) {
      const p = dot(w, deflate);
      for (let i = 0; i < d; i++) w[i] -= p * deflate[i];
    }
    const n = norm(w);
    if (n === 0) break;
    v = w.map((x) => x / n);
  }
  return v;
}

export function pcaAngles(unitVectors: Vec[], c: Vec): number[] {
  if (unitVectors.length === 0) return [];
  // residuals around the centroid, then centred again so the shared "away from the baseline"
  // direction does not swallow the first component; the angle shows how ideas differ.
  const raw = unitVectors.map((v) => v.map((x, i) => x - c[i]));
  const m = raw[0].map((_, i) => raw.reduce((a, r) => a + r[i], 0) / raw.length);
  const resid = raw.map((r) => r.map((x, i) => x - m[i]));
  const pc1 = powerIteration(resid, null, 1);
  const pc2 = powerIteration(resid, pc1, 2);
  return resid.map((r) => {
    const a = dot(r, pc1);
    const b = dot(r, pc2);
    return a === 0 && b === 0 ? 0 : Math.atan2(b, a);
  });
}

// ---------- TF-IDF fallback (when the embedding service is down) ----------

const STOP = new Set(
  "a an and are as at be by can do does for from has have how in into is it its of on or that the their them this to was what when where which who whom why will with without you your than then there these those not no nor but if so too very i me my we our us they he she his her vs per via about after before over under more most less does did done using use used based".split(
    " ",
  ),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
}

export function tfidfVectors(texts: string[]): { vectors: Vec[]; vocab: string[] } {
  const docs = texts.map(tokenize);
  const vocabMap = new Map<string, number>();
  for (const d of docs) for (const t of d) if (!vocabMap.has(t)) vocabMap.set(t, vocabMap.size);
  const N = docs.length;
  const df = new Array<number>(vocabMap.size).fill(0);
  for (const d of docs) for (const t of new Set(d)) df[vocabMap.get(t)!]++;
  const idf = df.map((x) => Math.log((1 + N) / (1 + x)) + 1);
  const vectors = docs.map((d) => {
    const v = new Array<number>(vocabMap.size).fill(0);
    for (const t of d) v[vocabMap.get(t)!] += 1;
    for (let i = 0; i < v.length; i++) v[i] *= idf[i];
    return normalize(v);
  });
  return { vectors, vocab: [...vocabMap.keys()] };
}

/** Top keywords for a literature query (no model needed). */
export function keywords(text: string, n = 6): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/)) {
    if (raw.length < 3 || STOP.has(raw) || seen.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
    if (out.length >= n) break;
  }
  return out.join(" ");
}

export function formatSigma(z: number | undefined): string {
  if (z === undefined || !Number.isFinite(z)) return "–";
  const s = z >= 0 ? "+" : "−";
  return `${s}${Math.abs(z).toFixed(1)}σ`;
}
