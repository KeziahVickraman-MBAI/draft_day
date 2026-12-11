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
  let reason = "";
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
        else reason = "the service answered with the wrong number of vectors";
      } else {
        reason = `HTTP ${res.status}: ${(await res.text()).slice(0, 120)}`;
      }
    } catch (e) {
      reason = e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 120) : "failed";
    }
  }
  const { vectors } = tfidfVectors(texts);
  const why = reason ? ` Reason: ${reason}.` : "";
  return {
    method: "tfidf",
    model: "TF-IDF (word-based)",
    vectors,
    note: embeddingsDisabled() && process.env.VERCEL && process.env.EMBED_DISABLE !== "1"
      ? "The deployed site uses a word-based TF-IDF cosine for distances (embeddings are off here). For the report figures, run Draft Day locally with `npm run backend`."
      : foreign
      ? `Another program is answering on ${embedUrl()}, so Draft Day did not use it. Distances use a word-based TF-IDF cosine. Run \`npm run backend\` on a free port and set EMBED_URL.`
      : process.env.VERCEL
        ? `The embedding service did not answer in time (it may be starting up), so distances use a word-based TF-IDF cosine. Try Recompute σ in a moment.${why}`
        : `Embedding service unreachable, so distances use a word-based TF-IDF cosine. Start it with \`npm run backend\` and recompute.${why}`,
  };
}

export interface EmbedHealth {
  up: boolean;
  model?: string;
  foreign?: boolean;
  disabled?: boolean;
  error?: string; // why the call failed (HTTP status or error name); never contains keys
  ms?: number;
}

// Sends one tiny real /embed request: /health never loads the model, /embed does.
export async function embedProbe(fetchImpl: typeof fetch = fetch, timeoutMs = 25_000): Promise<{ ok: boolean; ms: number; error?: string }> {
  const t0 = Date.now();
  try {
    const res = await fetchImpl(embedEndpoint("embed"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ texts: ["probe"] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, ms: Date.now() - t0, error: `HTTP ${res.status}: ${(await res.text()).slice(0, 160)}` };
    const j = (await res.json()) as { service?: string; vectors?: unknown[] };
    return { ok: j.service === SERVICE && Array.isArray(j.vectors) && j.vectors.length === 1, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 160) : "failed" };
  }
}

export async function embedHealth(fetchImpl: typeof fetch = fetch, timeoutMs = 1500): Promise<EmbedHealth> {
  if (embeddingsDisabled()) return { up: false, disabled: true };
  const t0 = Date.now();
  try {
    const res = await fetchImpl(embedEndpoint("health"), { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { up: false, error: `HTTP ${res.status}`, ms: Date.now() - t0 };
    const j = (await res.json()) as { service?: string; model?: string };
    if (j.service !== SERVICE) return { up: false, foreign: true, error: "answered, but not as draft-day-embed", ms: Date.now() - t0 };
    return { up: true, model: j.model, ms: Date.now() - t0 };
  } catch (e) {
    return { up: false, error: e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 160) : "failed", ms: Date.now() - t0 };
  }
}
