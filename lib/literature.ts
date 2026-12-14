// v2 literature check: six free scholarly APIs searched in parallel. Every LitWork shown in v2 was returned
// by one of these calls in this session and carries the API's name. If an API is down it returns nothing,
// never a guess. Keys (optional, free) are read here on the server only and never returned or logged.
import { redact } from "./llm.ts";
import { searchWorks, type LitResult } from "./openalex.ts";
import type { LitWork } from "./types.ts";

export type LitSource = NonNullable<LitWork["source"]>;
export const LIT_SOURCES: LitSource[] = ["OpenAlex", "Semantic Scholar", "Crossref", "arXiv", "Europe PMC", "SportRxiv"];

export interface SourceResult {
  source: LitSource;
  status: "ok" | "offline" | "empty";
  works: LitWork[];
  error?: string;
}

const TIMEOUT = 12_000;
const now = () => new Date().toISOString();
const strip = (t: string) => t.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const decode = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const doiUrl = (d?: string | null) => (d ? (d.startsWith("http") ? d : `https://doi.org/${d}`) : undefined);

/** Which APIs to use: all six unless LIT_SOURCES names a subset. OPENALEX_OFFLINE=1 or LITERATURE_OFFLINE=1 turns them all off. */
export function enabledSources(): LitSource[] {
  const want = (process.env.LIT_SOURCES || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return want.length ? LIT_SOURCES.filter((s) => want.includes(s.toLowerCase())) : LIT_SOURCES;
}
const offlineAll = () => process.env.LITERATURE_OFFLINE === "1" || process.env.OPENALEX_OFFLINE === "1";

async function getJson(url: string, fetchImpl: typeof fetch, headers: Record<string, string> = {}): Promise<unknown> {
  let res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { accept: "application/json", ...headers } });
  if (res.status === 429) {
    // rate-limited (keyless use): one short wait and a second try
    await new Promise((r) => setTimeout(r, 1200));
    res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { accept: "application/json", ...headers } });
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const work = (w: Omit<LitWork, "retrievedAt">): LitWork => ({ ...w, title: strip(decode(w.title)) || "(untitled)", retrievedAt: now() });

// ---------------------------------------------------------------- one function per API

async function openAlex(query: string, n: number, f: typeof fetch): Promise<LitWork[]> {
  const r: LitResult = await searchWorks(query, n, f, "titleAbstract");
  if (r.status === "offline") throw new Error(r.error || "offline");
  return r.works.map((w) => ({ ...w, source: "OpenAlex" as const, url: w.openalexId }));
}

async function semanticScholar(query: string, n: number, f: typeof fetch): Promise<LitWork[]> {
  const p = new URLSearchParams({ query, limit: String(n), fields: "title,year,venue,authors,externalIds,url,citationCount" });
  const key = process.env.SEMANTIC_SCHOLAR_API_KEY;
  const json = (await getJson(`https://api.semanticscholar.org/graph/v1/paper/search?${p}`, f, key ? { "x-api-key": key } : {})) as {
    data?: { paperId: string; title?: string; year?: number; venue?: string; url?: string; citationCount?: number; authors?: { name?: string }[]; externalIds?: { DOI?: string } }[];
  };
  return (json.data || []).filter((d) => d.paperId && d.title).map((d) => {
    const url = d.url || `https://www.semanticscholar.org/paper/${d.paperId}`;
    return work({ openalexId: url, source: "Semantic Scholar", url, title: d.title!, authors: (d.authors || []).map((a) => a.name || "").filter(Boolean).slice(0, 6), year: d.year, venue: d.venue || undefined, doi: d.externalIds?.DOI, citedBy: d.citationCount, query });
  });
}

async function crossref(query: string, n: number, f: typeof fetch): Promise<LitWork[]> {
  const p = new URLSearchParams({ "query.bibliographic": query, rows: String(n * 3), filter: "type:journal-article", select: "DOI,title,author,issued,container-title,is-referenced-by-count,URL" });
  const json = (await getJson(`https://api.crossref.org/works?${p}`, f)) as {
    message?: { items?: { DOI: string; title?: string[]; author?: { given?: string; family?: string }[]; issued?: { "date-parts"?: number[][] }; "container-title"?: string[]; "is-referenced-by-count"?: number; URL?: string }[] };
  };
  return (json.message?.items || []).filter((i) => i.DOI && i.title?.[0]).map((i) => {
    const url = doiUrl(i.DOI)!;
    return work({ openalexId: url, source: "Crossref", url, title: i.title![0], authors: (i.author || []).map((a) => [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean).slice(0, 6), year: i.issued?.["date-parts"]?.[0]?.[0], venue: i["container-title"]?.[0], doi: i.DOI, citedBy: i["is-referenced-by-count"], query });
  });
}

async function arxiv(query: string, n: number, f: typeof fetch): Promise<LitWork[]> {
  const terms = query.split(/\s+/).filter(Boolean).map((t) => `all:${t.replace(/[^a-z0-9-]/gi, "")}`).join("+AND+");
  const res = await f(`https://export.arxiv.org/api/query?search_query=${terms}&max_results=${n}`, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const out: LitWork[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const get = (tag: string) => e.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1];
    const url = get("id")?.trim();
    const title = get("title");
    if (!url || !title) continue;
    out.push(work({ openalexId: url, source: "arXiv", url, title, authors: [...e.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((a) => decode(a[1].trim())).slice(0, 6), year: Number(get("published")?.slice(0, 4)) || undefined, venue: "arXiv preprint", doi: get("arxiv:doi")?.trim(), query }));
  }
  return out;
}

async function europePmc(query: string, n: number, f: typeof fetch): Promise<LitWork[]> {
  const p = new URLSearchParams({ query, format: "json", pageSize: String(n), resultType: "lite" });
  const json = (await getJson(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?${p}`, f)) as {
    resultList?: { result?: { id: string; source: string; title?: string; authorString?: string; pubYear?: string; journalTitle?: string; doi?: string; citedByCount?: number }[] };
  };
  return (json.resultList?.result || []).filter((r) => r.id && r.title).map((r) => {
    const url = `https://europepmc.org/article/${r.source}/${r.id}`;
    return work({ openalexId: url, source: "Europe PMC", url, title: r.title!, authors: (r.authorString || "").replace(/\.$/, "").split(/,\s*/).filter(Boolean).slice(0, 6), year: Number(r.pubYear) || undefined, venue: r.journalTitle, doi: r.doi, citedBy: r.citedByCount, query });
  });
}

/** SportRxiv preprints (on OSF). OSF matches one word in the title, so it gets the sport, or the first word. */
async function sportrxiv(query: string, n: number, f: typeof fetch, sport?: string): Promise<LitWork[]> {
  const word = sport || query.split(/\s+/)[0] || query;
  const url = `https://api.osf.io/v2/preprints/?filter%5Bprovider%5D=sportrxiv&filter%5Btitle%5D=${encodeURIComponent(word)}&page%5Bsize%5D=${n}`;
  const json = (await getJson(url, f)) as { data?: { id: string; attributes?: { title?: string; date_published?: string; doi?: string | null }; links?: { html?: string } }[] };
  return (json.data || []).filter((d) => d.id && d.attributes?.title).map((d) => {
    const link = d.links?.html || `https://osf.io/preprints/sportrxiv/${d.id}`;
    return work({ openalexId: link, source: "SportRxiv", url: link, title: d.attributes!.title!, authors: [], year: Number(d.attributes!.date_published?.slice(0, 4)) || undefined, venue: "SportRxiv preprint", doi: d.attributes!.doi || undefined, query: word });
  });
}

const RUN: Record<LitSource, (q: string, n: number, f: typeof fetch, sport?: string) => Promise<LitWork[]>> = {
  OpenAlex: openAlex,
  "Semantic Scholar": semanticScholar,
  Crossref: crossref,
  arXiv: arxiv,
  "Europe PMC": europePmc,
  SportRxiv: sportrxiv,
};

/**
 * Crossref and Europe PMC rank loosely (a query with "two-minute" returns "The two-minute horse", 1922), so their
 * results must share two query words with the title, and name the sport in the title or the journal.
 */
const SPORTY = /sport|athlet|exercis|kinesiol|physical|coach|football|soccer|basketball|handball|netball|cricket|baseball|tennis|rugby|hockey|olymp|paralymp/i;
export function relevant(w: LitWork, query: string, sport?: string): boolean {
  const title = w.title.toLowerCase();
  const words = [...new Set(query.toLowerCase().split(/\s+/).filter((t) => t.length >= 3))];
  const hits = words.filter((t) => title.includes(t)).length;
  if (hits < Math.min(2, words.length)) return false;
  return sport ? title.includes(sport) || SPORTY.test(w.venue || "") : SPORTY.test(`${w.title} ${w.venue || ""}`);
}
const LOOSE: LitSource[] = ["Crossref", "Europe PMC"];

/** Search every enabled API for one query, in parallel. A failed API is "offline" for this search only. */
export async function searchAllSources(query: string, opts: { n?: number; sport?: string; fetchImpl?: typeof fetch; sources?: LitSource[] } = {}): Promise<SourceResult[]> {
  const sources = opts.sources ?? enabledSources();
  if (offlineAll()) return sources.map((source) => ({ source, status: "offline", works: [], error: "literature search turned off" }));
  const f = opts.fetchImpl ?? fetch;
  return Promise.all(
    sources.map(async (source): Promise<SourceResult> => {
      try {
        let works = await RUN[source](query, opts.n ?? 6, f, opts.sport);
        if (LOOSE.includes(source)) works = works.filter((w) => relevant(w, query, opts.sport)).slice(0, opts.n ?? 6);
        return { source, status: works.length ? "ok" : "empty", works };
      } catch (e) {
        return { source, status: "offline", works: [], error: redact(e instanceof Error ? e.message : String(e)).slice(0, 120) };
      }
    }),
  );
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Merge results across APIs: one entry per work (same DOI or same title), keeping the first API that returned it. */
export function dedupe(works: LitWork[]): LitWork[] {
  const out: LitWork[] = [];
  for (const w of works) {
    const doi = w.doi?.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
    if (out.some((x) => (doi && x.doi?.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "") === doi) || norm(x.title) === norm(w.title))) continue;
    out.push(w);
  }
  return out;
}

export const workLink = (w: LitWork) => w.url || doiUrl(w.doi) || w.openalexId;
