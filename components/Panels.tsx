"use client";
// "Essay evidence": one card per essay section with a live summary, a readiness bar that names what is
// missing (each with a fix link), and the exports: one essay pack, plus a small download per card.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { chartPoints, courtSvg, sig, stripSvg } from "@/lib/charts.ts";
import { CARD_FILES, chatlogSummary, evidence, fingerprint, sourceCounts, type CardKey, type EvidenceCard, type Fix } from "@/lib/evidence.ts";
import { IDEA_LOG_HEADER, allExports, ideaLogRows, measurement } from "@/lib/exports.ts";
import { requestTab } from "@/lib/nav.ts";
import { LOW_CONFIDENCE_WORDS } from "@/lib/novelty.ts";
import type { IterationKind, Run } from "@/lib/types.ts";
import { zip } from "@/lib/zip.ts";
import type { Ctx } from "./DraftDay";
import { Button, Label, inputCls } from "./ui";

// ---------------------------------------------------------------- file helpers

const MIME: Record<string, string> = { svg: "image/svg+xml", csv: "text/csv", md: "text/markdown", png: "image/png", zip: "application/zip", txt: "text/plain" };

function download(name: string, content: string | Blob) {
  const ext = name.split(".").pop() || "txt";
  const blob = typeof content === "string" ? new Blob([content], { type: MIME[ext] || "text/plain" }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/^figures\//, "");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function svgToPngDataUrl(svg: string, scale = 3): Promise<string> {
  const m = svg.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  const w = m ? Number(m[1]) : 600;
  const h = m ? Number(m[2]) : 400;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("SVG did not load"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    const g = canvas.getContext("2d")!;
    g.scale(scale, scale);
    g.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const dataUrlBytes = (u: string) => Uint8Array.from(atob(u.split(",")[1]), (c) => c.charCodeAt(0));

async function allPngs(files: Record<string, string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const n of Object.keys(files).filter((x) => x.endsWith(".svg"))) out[n.replace(/\.svg$/, ".png")] = await svgToPngDataUrl(files[n]);
  return out;
}

// ---------------------------------------------------------------- "last made" record (per browser, per run)

type Made = Partial<Record<CardKey, { at: string; fp: string }>>;
const madeKey = (runId: string) => `draftday.exports.${runId}`;

function useMade(run: Run) {
  const [made, setMade] = useState<Made>({});
  useEffect(() => {
    try {
      setMade(JSON.parse(localStorage.getItem(madeKey(run.id)) || "{}") as Made);
    } catch {
      setMade({});
    }
  }, [run.id]);
  // fingerprints of what each card would export now (fixed stamp, so only data changes count)
  const fps = useMemo(() => {
    const files = allExports(run, { stamp: "-" });
    return Object.fromEntries((Object.keys(CARD_FILES) as CardKey[]).map((k) => [k, fingerprint(CARD_FILES[k].map((f) => files[f] ?? ""))])) as Record<CardKey, string>;
  }, [run]);
  const mark = useCallback(
    (keys: CardKey[]) => {
      setMade((prev) => {
        const at = new Date().toISOString();
        const next = { ...prev };
        for (const k of keys) next[k] = { at, fp: fps[k] };
        try {
          localStorage.setItem(madeKey(run.id), JSON.stringify(next));
        } catch {
          // storage full: the record is only a convenience
        }
        return next;
      });
    },
    [fps, run.id],
  );
  return { made, fps, mark };
}

function when(iso: string): string {
  const d = new Date(iso);
  const t = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `today ${t}` : `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${t}`;
}

function MadeNote({ rec, fp }: { rec?: { at: string; fp: string }; fp: string }) {
  if (!rec) return <span className="text-muted">Not exported yet</span>;
  if (rec.fp !== fp)
    return (
      <span className="text-amber-900">
        Out of date <span className="text-muted">· data changed since {when(rec.at)}</span>
      </span>
    );
  return <span className="text-muted">Last made {when(rec.at)}</span>;
}

// ---------------------------------------------------------------- building blocks

function StatusChip({ card }: { card: EvidenceCard }) {
  return card.ready ? (
    <span className="shrink-0 rounded-full border border-ink/25 px-2 py-0.5 text-[11px] font-semibold">Ready</span>
  ) : (
    <span className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
      {card.missing.length} missing
    </span>
  );
}

function SmallLink({ children, onClick, busy }: { children: ReactNode; onClick: () => void; busy?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="inline-flex min-h-8 items-center font-semibold text-accent hover:underline disabled:opacity-50">
      {busy ? "Preparing…" : children}
    </button>
  );
}

function Card({
  card,
  children,
  foot,
  wide,
}: {
  card: EvidenceCard;
  children: ReactNode;
  foot: ReactNode;
  wide?: boolean;
}) {
  return (
    <article id={`ev-${card.key}`} aria-labelledby={`ev-${card.key}-title`} className={`flex min-w-0 scroll-mt-20 flex-col rounded-xl border border-hair p-4 ${wide ? "md:col-span-2 xl:col-span-3" : ""}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{card.section}</div>
          <h3 id={`ev-${card.key}-title`} className="text-lg font-bold leading-tight">
            {card.title}
          </h3>
        </div>
        <StatusChip card={card} />
      </header>
      {card.missing.length ? (
        <ul className="mt-2 space-y-0.5 text-xs text-amber-900">
          {card.missing.map((m) => (
            <li key={m.text}>{m.text}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 min-w-0 flex-1 text-sm">{children}</div>
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-hair pt-2 text-xs">{foot}</footer>
    </article>
  );
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; t: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-md border border-ink/20 p-0.5 text-xs font-semibold">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          aria-pressed={value === o.v}
          onClick={() => onChange(o.v)}
          className={`min-h-8 rounded px-2.5 ${value === o.v ? "bg-ink text-white" : "text-ink hover:bg-wash"}`}
        >
          {o.t}
        </button>
      ))}
    </div>
  );
}

const KIND_LABEL: Record<IterationKind, string> = {
  prompt: "prompt",
  card: "card",
  brief: "brief",
  rescore: "scores",
  keep: "picks",
  decision: "decision",
  rework: "rework",
  manual: "typed",
};

// ---------------------------------------------------------------- the cards

function IdeasCard({ run, card, foot }: { run: Run; card: EvidenceCard; foot: ReactNode }) {
  const n = sourceCounts(run);
  const rows = useMemo(() => ideaLogRows(run), [run]);
  const col = (name: (typeof IDEA_LOG_HEADER)[number]) => IDEA_LOG_HEADER.indexOf(name);
  const judged = new Set(run.judgements.map((j) => j.ideaId)).size;
  const kept = run.keptIds.length;
  return (
    <Card card={card} foot={foot}>
      <dl className="grid grid-cols-3 gap-2">
        {[
          [n.human, "mine"],
          [n["ai-plain"], "plain prompt"],
          [n["ai-draftday"], "Draft Day"],
        ].map(([v, l]) => (
          <div key={l as string}>
            <dd className="font-display text-2xl font-bold tabular-nums">{v}</dd>
            <dt className="text-xs text-muted">{l}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-2">
        {run.keptConfirmedAt ? `${kept} sent to the scouts` : kept ? `${kept} picked, not sent yet` : "None picked yet"}
        {judged ? ` · ${judged} judged` : ""}
        {Object.keys(run.decisions).length ? ` · ${Object.keys(run.decisions).length} decided` : ""}
      </p>
      <div className="mt-3 overflow-hidden rounded-md border border-hair">
        <table className="w-full table-fixed text-xs">
          <caption className="sr-only">First rows of idea-log.csv</caption>
          <thead className="bg-wash text-left text-muted">
            <tr>
              <th className="w-9 px-2 py-1 font-semibold">code</th>
              <th className="hidden w-20 px-2 py-1 font-semibold sm:table-cell">source</th>
              <th className="px-2 py-1 font-semibold">title</th>
              <th className="w-[5.5rem] px-2 py-1 text-right font-semibold">z</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 3).map((r) => (
              <tr key={r[col("code")]} className="border-t border-hair">
                <td className="px-2 py-1 font-mono font-semibold">{r[col("code")]}</td>
                <td className="hidden px-2 py-1 text-muted sm:table-cell">{r[col("source")]}</td>
                <td className="truncate px-2 py-1" title={r[col("title")]}>
                  {r[col("title")]}
                </td>
                <td className="whitespace-nowrap px-2 py-1 text-right font-mono tabular-nums">{r[col("z")] === "not scored" ? <span className="text-muted">not scored</span> : r[col("z")] ? sig(Number(r[col("z")])) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-muted">
        idea-log.csv · first 3 of {rows.length} rows · {IDEA_LOG_HEADER.length} columns
      </p>
    </Card>
  );
}

function MethodCard({ run, card, foot }: { run: Run; card: EvidenceCard; foot: ReactNode }) {
  const m = useMemo(() => measurement(run), [run]);
  const thumb = useMemo(() => (run.novelty ? stripSvg(chartPoints(run)) : ""), [run]);
  return (
    <Card card={card} foot={foot}>
      <p className="rounded bg-wash px-2 py-1.5 font-mono text-xs sm:text-[13px]">z = (distance from the mean − μ₀) / σ₀</p>
      {m ? (
        <>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 tabular-nums">
            <dt className="text-muted">Baseline</dt>
            <dd>{m.n} plain-prompt ideas</dd>
            <dt className="text-muted">μ₀ · σ₀</dt>
            <dd className="font-mono text-[13px]">
              {m.mu0.toFixed(4)} · {m.sigma0.toFixed(4)}
            </dd>
            <dt className="text-muted">Distance</dt>
            <dd className="break-words">{m.model}</dd>
            <dt className="text-muted">Lanes</dt>
            <dd className="break-words">{m.lanes.join(", ") || "–"}</dd>
            <dt className="text-muted">Low conf.</dt>
            <dd>
              {m.low} of {m.scored} scores <span className="text-muted">(under {LOW_CONFIDENCE_WORDS} words)</span>
            </dd>
          </dl>
          <p className="mt-2">
            Average:{" "}
            {m.means.map((g, k) => (
              <span key={g.source}>
                {k ? " · " : ""}
                {g.label} <span className="font-mono tabular-nums">{g.mean === null ? "–" : sig(g.mean)}</span>
              </span>
            ))}
          </p>
          <div className="chart mt-2 rounded border border-hair" aria-hidden dangerouslySetInnerHTML={{ __html: thumb }} />
          <p className="mt-1 text-xs text-muted">Strip chart (Figure 5), same data as the export.</p>
        </>
      ) : (
        <p className="mt-3 text-muted">Not computed yet: the baseline runs when you generate prospects.</p>
      )}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-semibold">Full method</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed">
          <li>The plain prompt “Give me 10 sports-analytics research paper ideas.” runs 3 times per model lane with no brief: the mean.</li>
          <li>Every idea is embedded as its title plus its one-sentence research question. Centroid c = mean of the baseline vectors.</li>
          <li>Baseline cosine distances to c give μ₀ and σ₀. Baseline ideas average 0σ by construction.</li>
          <li>Ideas without their own question are not scored; under {LOW_CONFIDENCE_WORDS} words is low confidence.</li>
          <li>Court chart: distance from the crosshair encodes z; direction is a 2-D PCA and has no unit.</li>
        </ol>
        {m?.method === "tfidf" ? <p className="mt-2 text-amber-900">TF-IDF only sees shared words, so unrelated ideas hit the same ceiling. Start the embeddings service for finer distances.</p> : null}
      </details>
    </Card>
  );
}

function IterationsCard({ ctx, card, foot, open, setOpen }: { ctx: Ctx; card: EvidenceCard; foot: ReactNode; open: boolean; setOpen: (b: boolean) => void }) {
  const { run, act, busy } = ctx;
  const [f, setF] = useState({ what: "", why: "", effect: "" });
  const its = run.iterations;
  const noWhy = its.filter((it) => !it.why.trim()).length;
  const last = its
    .map((it, i) => ({ it, i }))
    .slice(-3)
    .reverse();
  return (
    <Card card={card} foot={foot} wide={open}>
      <p>
        {its.length ? `${its.length} ${its.length === 1 ? "change" : "changes"} recorded` : "Nothing recorded yet."}{" "}
        <span className="text-muted">Draft Day fills in what changed; you write why.</span>
      </p>
      {its.length ? (
        <p className={`mt-1 text-xs font-semibold ${noWhy ? "text-amber-900" : "text-muted"}`}>
          {noWhy ? `${noWhy} ${noWhy === 1 ? "change has" : "changes have"} no reason yet` : "Every change has a reason"}
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted">Picking or writing a card, editing the brief, re-running scores, sending picks and scout decisions are recorded here.</p>
      )}

      {!open && last.length ? (
        <ol className="mt-3 space-y-2">
          {last.map(({ it, i }) => (
            <li key={i} className="border-l-2 border-hair pl-2">
              <div className="text-xs text-muted">
                <span className="font-mono">#{i + 1}</span> {it.kind ? KIND_LABEL[it.kind] : it.auto ? "auto" : "typed"}
              </div>
              <div className="line-clamp-2">{it.what}</div>
              {it.why ? <div className="mine line-clamp-2 text-[13px]">{it.why}</div> : <div className="text-xs text-amber-900">no reason yet</div>}
              {it.effect ? <div className="line-clamp-1 text-xs text-muted">Effect: {it.effect}</div> : null}
            </li>
          ))}
        </ol>
      ) : null}

      {open ? (
        <div className="mt-3 space-y-3">
          <ol className="space-y-2">
            {its.map((it, i) => (
              <li key={`${i}-${it.at}`} className="grid gap-2 rounded-lg border border-hair p-3 md:grid-cols-[2rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                <span className="font-mono text-xs font-bold">#{i + 1}</span>
                <div>
                  <div className="text-xs text-muted">
                    {it.kind ? KIND_LABEL[it.kind] : it.auto ? "auto" : "typed"} · {when(it.at)}
                  </div>
                  <div>{it.what}</div>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold" htmlFor={`why-${i}`}>
                    Why {it.why ? "" : <span className="font-normal text-amber-900">· needed</span>}
                  </label>
                  <textarea
                    id={`why-${i}`}
                    rows={2}
                    className={`${inputCls} mine py-1`}
                    placeholder="your reason, in your words"
                    defaultValue={it.why}
                    onBlur={(e) => e.target.value !== it.why && act("editIteration", { index: i, why: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold" htmlFor={`eff-${i}`}>
                    Effect
                  </label>
                  <textarea
                    id={`eff-${i}`}
                    rows={2}
                    className={`${inputCls} py-1 text-sm`}
                    placeholder="what it did to the ideas"
                    defaultValue={it.effect}
                    onBlur={(e) => e.target.value !== it.effect && act("editIteration", { index: i, effect: e.target.value })}
                  />
                </div>
              </li>
            ))}
          </ol>
          <form
            className="grid gap-2 rounded-lg bg-wash p-3 md:grid-cols-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act("addIteration", f)) setF({ what: "", why: "", effect: "" });
            }}
          >
            <div className="text-sm font-semibold md:col-span-3">Add a change Draft Day did not see</div>
            {(["what", "why", "effect"] as const).map((k) => (
              <div key={k} className="space-y-1">
                <Label htmlFor={`it-${k}`}>{k === "what" ? "What I changed" : k === "why" ? "Why" : "Effect"}</Label>
                <input id={`it-${k}`} className={`${inputCls} mine`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
              </div>
            ))}
            <div>
              <Button type="submit" kind="secondary" busy={busy === "addIteration"} disabled={!f.what.trim()}>
                Add row
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      <div className="mt-3">
        <Button kind="secondary" onClick={() => setOpen(!open)}>
          {open ? "Close the log" : its.length ? `Open the log (${its.length}) and write reasons` : "Add a row"}
        </Button>
      </div>
    </Card>
  );
}

function ChatlogCard({ run, card, foot }: { run: Run; card: EvidenceCard; foot: ReactNode }) {
  const s = useMemo(() => chatlogSummary(run), [run]);
  const [all, setAll] = useState(false);
  return (
    <Card card={card} foot={foot} wide={all}>
      <p>
        {s.total} {s.total === 1 ? "entry" : "entries"}
        {s.byStep.length ? <span className="text-muted"> · {s.byStep.map(([k, v]) => `${k} ${v}`).join(" · ")}</span> : null}
      </p>
      {s.byModel.length ? (
        <ul className="mt-2 space-y-0.5 text-xs">
          {s.byModel.slice(0, 4).map(([m, v]) => (
            <li key={m} className="flex justify-between gap-3">
              <span className="truncate font-mono">{m}</span>
              <span className="tabular-nums text-muted">{v}</span>
            </li>
          ))}
          {s.byModel.length > 4 ? <li className="text-muted">+{s.byModel.length - 4} more</li> : null}
        </ul>
      ) : null}
      {s.last.length ? (
        <>
          <div className="mt-3 text-xs font-semibold text-muted">Last prompts</div>
          <ol className="mt-1 space-y-1">
            {s.last.map((l) => (
              <li key={l.n} className="min-w-0 text-xs">
                <div className="truncate">
                  <span className="font-mono text-muted">#{l.n}</span> {l.step}
                </div>
                <div className="truncate text-muted" title={l.line}>
                  {l.line || "(empty prompt)"}
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <p className="mt-3 rounded-md border border-hair bg-wash p-2 text-xs">
        Appendix B also needs your long ChatGPT chatlog. Draft Day does not produce it: export that conversation from ChatGPT and add it yourself.
      </p>
      {all ? (
        <ol className="mt-3 max-h-[480px] space-y-3 overflow-y-auto">
          {run.chatlog
            .map((c, i) => ({ c, i }))
            .reverse()
            .map(({ c, i }) => (
              <li key={i} className="rounded-lg border border-hair p-3">
                <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                  <span className="font-mono">#{i + 1}</span>
                  <span>{c.step}</span>
                  <span>{c.lane}</span>
                  <span>{c.settings}</span>
                  <span>{c.promptVersion}</span>
                  {c.mock ? <span className="font-semibold">sample</span> : null}
                </div>
                {c.note ? <p className="mt-1 text-xs text-amber-900">{c.note}</p> : null}
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs font-semibold">prompt and response</summary>
                  <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-wash p-2 text-xs">{c.prompt}</pre>
                  <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-wash p-2 text-xs">{c.response}</pre>
                </details>
              </li>
            ))}
        </ol>
      ) : null}
      {s.total ? (
        <div className="mt-2">
          <SmallLink onClick={() => setAll(!all)}>{all ? "Hide entries" : `Show all ${s.total} entries`}</SmallLink>
        </div>
      ) : null}
    </Card>
  );
}

type Theme = "light" | "dark";
type Fmt = "svg" | "png";
const FIG_FILE: Record<"court" | "strip", Record<Theme, string>> = {
  court: { light: "figures/court-light.svg", dark: "figures/court.svg" },
  strip: { light: "figures/strip.svg", dark: "figures/strip-dark.svg" },
};

function FiguresCard({ run, card, foot, theme, setTheme, fmt, setFmt }: { run: Run; card: EvidenceCard; foot: ReactNode; theme: Theme; setTheme: (t: Theme) => void; fmt: Fmt; setFmt: (f: Fmt) => void }) {
  const svgs = useMemo(() => {
    if (!run.novelty) return null;
    const pts = chartPoints(run);
    return { court: courtSvg(pts, { theme, mu0: run.novelty.mu0, sigma0: run.novelty.sigma0, method: run.novelty.model }), strip: stripSvg(pts, { theme }) };
  }, [run, theme]);
  return (
    <Card card={card} foot={foot}>
      <div className="flex flex-wrap gap-2">
        <Seg label="Figure theme" value={theme} onChange={setTheme} options={[{ v: "light", t: "Light" }, { v: "dark", t: "Dark" }]} />
        <Seg label="File format" value={fmt} onChange={setFmt} options={[{ v: "svg", t: "SVG" }, { v: "png", t: "PNG" }]} />
      </div>
      {svgs ? (
        <div className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[2fr_3fr] sm:gap-2">
          <figure className="min-w-0 max-w-[11rem] sm:max-w-none">
            <div className="chart overflow-hidden rounded border border-hair" aria-hidden dangerouslySetInnerHTML={{ __html: svgs.court }} />
            <figcaption className="mt-1 text-xs text-muted">Cover · court</figcaption>
          </figure>
          <figure className="min-w-0">
            <div className="chart overflow-hidden rounded border border-hair" aria-hidden dangerouslySetInnerHTML={{ __html: svgs.strip }} />
            <figcaption className="mt-1 text-xs text-muted">Figure 5 · strip</figcaption>
          </figure>
        </div>
      ) : (
        <p className="mt-3 text-muted">The figures appear once prospects are scored.</p>
      )}
    </Card>
  );
}

function LiteratureCard({ run, card, foot }: { run: Run; card: EvidenceCard; foot: ReactNode }) {
  const plan = run.plan;
  const n = plan?.literature.length ?? 0;
  const v = plan ? plan.literature.filter((w) => plan.verified[w.openalexId]).length : 0;
  return (
    <Card card={card} foot={foot}>
      {plan ? (
        <>
          <p>
            <span className="font-display text-2xl font-bold tabular-nums">{n}</span> <span className="text-muted">works from OpenAlex</span> ·{" "}
            <span className="font-display text-2xl font-bold tabular-nums">{v}</span> <span className="text-muted">verified by you</span>
          </p>
          {n ? (
            <div className="mt-2 flex h-1.5 gap-0.5" aria-hidden>
              {plan.literature.map((w) => (
                <span key={w.openalexId} className={`flex-1 rounded-full ${plan.verified[w.openalexId] ? "bg-ink" : "bg-hair"}`} />
              ))}
            </div>
          ) : null}
          <ul className="mt-3 space-y-1 text-xs">
            {plan.literature.slice(0, 3).map((w) => (
              <li key={w.openalexId} className="flex min-w-0 gap-2">
                <span className={`shrink-0 font-semibold ${plan.verified[w.openalexId] ? "text-ink" : "text-muted"}`}>{plan.verified[w.openalexId] ? "verified" : "unchecked"}</span>
                <span className="truncate" title={w.title}>
                  {w.title} {w.year ? `(${w.year})` : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted">Built in Plan from OpenAlex results only. Nothing a model suggests is listed as a source.</p>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- panel

export function Panels({ ctx }: { ctx: Ctx }) {
  const { run, act, go, busy } = ctx;
  const ev = useMemo(() => evidence(run), [run]);
  const { made, fps, mark } = useMade(run);
  const [openLog, setOpenLog] = useState(false);
  const [theme, setTheme] = useState<Theme>("light");
  const [fmt, setFmt] = useState<Fmt>("svg");
  const [packing, setPacking] = useState<"zip" | "save" | "fig" | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const byKey = Object.fromEntries(ev.cards.map((c) => [c.key, c])) as Record<CardKey, EvidenceCard>;

  const fix = (f: Fix) => {
    if (f.action) return void act(f.action);
    if (f.open === "iterations") {
      setOpenLog(true);
      setTimeout(() => document.getElementById("ev-iterations")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
      return;
    }
    if (f.tab) requestTab(f.tab);
    if (f.step) go(f.step);
  };

  const one = (key: CardKey, file: string) => {
    download(file, allExports(run)[file] ?? "");
    mark([key]);
  };

  const figures = async () => {
    setPacking("fig");
    try {
      const files = allExports(run);
      for (const kind of ["court", "strip"] as const) {
        const name = FIG_FILE[kind][theme];
        if (!files[name]) continue;
        if (fmt === "svg") download(name, files[name]);
        else download(name.replace(/\.svg$/, ".png"), await (await fetch(await svgToPngDataUrl(files[name]))).blob());
      }
      mark(["figures"]);
    } finally {
      setPacking(null);
    }
  };

  const pack = async () => {
    setPacking("zip");
    try {
      const files: Record<string, string | Uint8Array> = { ...allExports(run) };
      const pngs = await allPngs(files as Record<string, string>);
      for (const [n, u] of Object.entries(pngs)) files[n] = dataUrlBytes(u);
      files["README.txt"] = readme(run, ev);
      const bytes = zip(files);
      download(`draft-day-essay-pack-${new Date().toISOString().slice(0, 10)}-${run.id}.zip`, new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/zip" }));
      mark(Object.keys(CARD_FILES) as CardKey[]);
    } finally {
      setPacking(null);
    }
  };

  const save = async () => {
    setPacking("save");
    setSaved(null);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ runId: run.id, snapshot: run, png: await allPngs(allExports(run)) }),
      });
      const j = (await res.json().catch(() => ({}))) as { dir?: string; files?: string[]; error?: string };
      if (j.dir) {
        setSaved(`Saved ${j.files?.length} files to ${j.dir}/`);
        mark(Object.keys(CARD_FILES) as CardKey[]);
      } else setSaved(j.error || "Save failed");
    } catch {
      setSaved("Save failed: server unreachable");
    } finally {
      setPacking(null);
    }
  };

  const foot = (key: CardKey, link: ReactNode) => (
    <>
      <MadeNote rec={made[key]} fp={fps[key]} />
      {link}
    </>
  );
  const fileLink = (key: CardKey, file: string) => <SmallLink onClick={() => one(key, file)}>Download {file}</SmallLink>;

  const stale = (Object.keys(CARD_FILES) as CardKey[]).filter((k) => made[k] && made[k]!.fp !== fps[k]).length;
  const lastAll = Object.values(made).map((m) => m!.at).sort().pop();

  return (
    <section id="evidence" aria-labelledby="evidence-title" className="space-y-4">
      {/* readiness bar */}
      <div className="rounded-xl border border-hair p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h2 id="evidence-title" className="text-xl font-bold sm:text-2xl">
              Essay evidence: {ev.ready} of {ev.total} ready
            </h2>
            <div className="mt-2 flex gap-1" role="img" aria-label={`${ev.ready} of ${ev.total} sections ready`}>
              {ev.cards.map((c) => (
                <span key={c.key} title={`${c.title}: ${c.ready ? "ready" : "missing"}`} className={`h-1.5 w-8 rounded-full sm:w-10 ${c.ready ? "bg-ink" : "bg-hair"}`} />
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button busy={packing === "zip"} onClick={pack}>
              Download essay pack (.zip)
            </Button>
            <Button kind="secondary" busy={packing === "save"} onClick={save}>
              Save to ./exports
            </Button>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">
          {lastAll ? `Last export ${when(lastAll)}` : "Nothing exported yet"}
          {stale ? <span className="text-amber-900"> · {stale} out of date</span> : null}
          {saved ? <span className="text-ink"> · {saved}</span> : null}
        </p>
        {ev.missing.length ? (
          <ul className="mt-3 divide-y divide-hair border-t border-hair">
            {ev.missing.map((m) => (
              <li key={m.text} className="flex flex-wrap items-center justify-between gap-x-4 py-1.5 text-sm">
                <span className="min-w-0">
                  <span className="text-muted">{byKey[m.card].title}:</span> {m.text}
                </span>
                <SmallLink busy={m.action ? busy === m.action : false} onClick={() => fix(m)}>
                  {m.label}
                </SmallLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm">Everything the essay needs from Draft Day is here. Remember the ChatGPT chatlog for Appendix B.</p>
        )}
      </div>

      {/* one card per essay section */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 xl:grid-cols-3">
        <IdeasCard run={run} card={byKey.ideas} foot={foot("ideas", fileLink("ideas", "idea-log.csv"))} />
        <MethodCard run={run} card={byKey.method} foot={foot("method", fileLink("method", "method.md"))} />
        <IterationsCard ctx={ctx} card={byKey.iterations} open={openLog} setOpen={setOpenLog} foot={foot("iterations", fileLink("iterations", "iteration-log.md"))} />
        <ChatlogCard run={run} card={byKey.chatlog} foot={foot("chatlog", fileLink("chatlog", "chatlog.md"))} />
        <FiguresCard
          run={run}
          card={byKey.figures}
          theme={theme}
          setTheme={setTheme}
          fmt={fmt}
          setFmt={setFmt}
          foot={foot(
            "figures",
            run.novelty ? (
              <SmallLink busy={packing === "fig"} onClick={figures}>
                Download both .{fmt}
              </SmallLink>
            ) : null,
          )}
        />
        <LiteratureCard run={run} card={byKey.literature} foot={foot("literature", fileLink("literature", "literature-map.md"))} />
      </div>
    </section>
  );
}

function readme(run: Run, ev: ReturnType<typeof evidence>): string {
  return [
    `Draft Day essay pack`,
    `Run ${run.id} · mode ${run.mode} · exported ${new Date().toISOString()}`,
    ``,
    `Essay evidence: ${ev.ready} of ${ev.total} ready`,
    ...ev.missing.map((m) => `  missing (${m.card}): ${m.text}`),
    ``,
    `idea-log.csv            Section 1, Table 1: every idea with source, card, z-score and scout scores`,
    `method.md               Section 2: the novelty formula and this run's numbers`,
    `iteration-log.md        Section 2.3, Table 3: what changed, why, and the effect`,
    `chatlog.md              Appendix B: every prompt and response in order`,
    `literature-map.md       References: OpenAlex results only, ticked = verified by me`,
    `figures/court*.svg/png  Cover (court.* is dark, court-light.* is light)`,
    `figures/strip*.svg/png  Figure 5 (strip.* is light, strip-dark.* is dark)`,
    ``,
    `Not included: the long ChatGPT chatlog for Appendix B. Export it from ChatGPT.`,
    ``,
  ].join("\n");
}
