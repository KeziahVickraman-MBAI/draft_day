// Vectors for the novelty index: the local embedding service if it is up, else TF-IDF.
import { embedEndpoint, embedUrl } from "./env.ts";
import { tfidfVectors, type Vec } from "./novelty.ts";

export interface Embedded {
  method: "embeddings" | "tfidf";
  model: string;
  vectors: Vec[];
  note?: string;
}

export const SERVICE = "draft-day-embed";
// Short wait so a cold or missing service falls back to TF-IDF instead of leaving the button spinning.
const EMBED_TIMEOUT_MS = 15_000;

// The embeddings backend does not answer reliably on Vercel, so the deployed site skips it
// (no wait) unless EMBED_ENABLE=1. EMBED_DISABLE=1 turns it off everywhere.
export function embeddingsDisabled(): boolean {
  if (process.env.EMBED_DISABLE === "1") return true;
  return Boolean(process.env.VERCEL) && process.env.EMBED_ENABLE !== "1";
}

export async function embedTexts(texts: string[], fetchImpl: typeof fetch = fetch): Promise<Embedded> {
  let foreign = false;
  if (!embeddingsDisabled()) {
    try {
      const res = await fetchImpl(embedEndpoint("embed"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ texts }),
        signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
      });
      if (res.ok) {
        const json = (await res.json()) as { service?: string; model: string; vectors: Vec[] };
        // only trust our own service: another app may be listening on the same port
        if (json.service === SERVICE && Array.isArray(json.vectors) && json.vectors.length === texts.length) {
          return { method: "embeddings", model: json.model, vectors: json.vectors };
        }
        if (json.service !== SERVICE) foreign = true;
      }
    } catch {
      // fall through to TF-IDF
    }
  }
  const { vectors } = tfidfVectors(texts);
  return {
    method: "tfidf",
    model: "TF-IDF (word-based)",
    vectors,
    note: embeddingsDisabled() && process.env.VERCEL && process.env.EMBED_DISABLE !== "1"
      ? "The deployed site uses a word-based TF-IDF cosine for distances (embeddings are off here). For the report figures, run Draft Day locally with `npm run backend`."
      : foreign
      ? `Another program is answering on ${embedUrl()}, so Draft Day did not use it. Distances use a word-based TF-IDF cosine. Run \`npm run backend\` on a free port and set EMBED_URL.`
      : process.env.VERCEL
        ? "The embedding service did not answer in time (it may be starting up), so distances use a word-based TF-IDF cosine. Try Recompute σ in a moment."
        : "Embedding service unreachable, so distances use a word-based TF-IDF cosine. Start it with `npm run backend` and recompute.",
  };
}

export async function embedHealth(fetchImpl: typeof fetch = fetch): Promise<{ up: boolean; model?: string; foreign?: boolean }> {
  if (embeddingsDisabled()) return { up: false };
  try {
    const res = await fetchImpl(embedEndpoint("health"), { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return { up: false };
    const j = (await res.json()) as { service?: string; model?: string };
    if (j.service !== SERVICE) return { up: false, foreign: true };
    return { up: true, model: j.model };
  } catch {
    return { up: false };
  }
}
