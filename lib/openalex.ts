// OpenAlex is the only place a citation may come from. Every LitWork in the app was returned
// by this function in this session. If OpenAlex is unreachable we show nothing, never a guess.
import type { LitWork } from "./types.ts";

export interface LitResult {
  status: "ok" | "offline" | "empty";
  works: LitWork[];
  query: string;
  url: string;
  error?: string;
}

interface OAWork {
  id: string;
  display_name?: string;
  title?: string;
  publication_year?: number;
  doi?: string | null;
  cited_by_count?: number;
  authorships?: { author?: { display_name?: string } }[];
  primary_location?: { source?: { display_name?: string } | null } | null;
}

/** "all" searches full text (broad); "titleAbstract" matches titles and abstracts only (precise, for short keyword queries). */
export type SearchMode = "all" | "titleAbstract";

export function openAlexUrl(query: string, n: number, mode: SearchMode = "all"): string {
  const p = new URLSearchParams();
  // a comma would split an OpenAlex filter, so it is dropped from filter queries
  if (mode === "titleAbstract") p.set("filter", `title_and_abstract.search:${query.replace(/,/g, " ")}`);
  else p.set("search", query);
  p.set("per_page", String(n));
  p.set("select", "id,display_name,publication_year,doi,cited_by_count,authorships,primary_location");
  const mailto = process.env.OPENALEX_MAILTO;
  if (mailto) p.set("mailto", mailto);
  // Without a key every caller on the same IP shares one small free daily budget (about 100 searches).
  // A free key (openalex.org/settings/api) gives its own budget. Server-side only; never shown.
  const key = process.env.OPENALEX_API_KEY;
  if (key) p.set("api_key", key);
  return `https://api.openalex.org/works?${p.toString()}`;
}

export function toLitWork(w: OAWork, query: string): LitWork {
  return {
    openalexId: w.id,
    source: "OpenAlex",
    title: w.display_name || w.title || "(untitled)",
    authors: (w.authorships || []).map((a) => a.author?.display_name || "").filter(Boolean).slice(0, 6),
    year: w.publication_year,
    venue: w.primary_location?.source?.display_name || undefined,
    doi: w.doi || undefined,
    citedBy: w.cited_by_count,
    query,
    retrievedAt: new Date().toISOString(),
  };
}

export async function searchWorks(query: string, n = 5, fetchImpl: typeof fetch = fetch, mode: SearchMode = "all"): Promise<LitResult> {
  const url = openAlexUrl(query, n, mode);
  const shown = url.replace(/mailto=[^&]+/, "mailto=…").replace(/api_key=[^&]+/, "api_key=…");
  if (process.env.OPENALEX_OFFLINE === "1") return { status: "offline", works: [], query, url: shown, error: "OPENALEX_OFFLINE=1" };
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(12_000), headers: { accept: "application/json" } });
    if (!res.ok) return { status: "offline", works: [], query, url: shown, error: `HTTP ${res.status}` };
    const json = (await res.json()) as { results?: OAWork[] };
    const works = (json.results || []).filter((w) => w && w.id).map((w) => toLitWork(w, query));
    return { status: works.length ? "ok" : "empty", works, query, url: shown };
  } catch (e) {
    return { status: "offline", works: [], query, url: shown, error: e instanceof Error ? e.message : String(e) };
  }
}

export function formatWork(w: LitWork): string {
  const a = w.authors.length > 2 ? `${w.authors[0]} et al.` : w.authors.join(" & ");
  const strip = (t: string) => t.trim().replace(/[.\s]+$/, "");
  return `${a || "Unknown author"} (${w.year ?? "n.d."}). ${strip(w.title)}${w.venue ? `. ${strip(w.venue)}` : ""}.`;
}
