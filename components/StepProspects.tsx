"use client";
import { useMemo, useState } from "react";
import { FAMILIES } from "@/config/cards.ts";
import { chartPoints, courtSvg, rankedIdeas, sig, stripSvg } from "@/lib/charts.ts";
import { MAX_KEEP } from "@/lib/steps.ts";
import type { Source } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { IdeaFocus } from "./IdeaFocus";
import { NoveltyMap } from "./NoveltyMap";
import { RankChart } from "./RankChart";
import { Button, Gate, Label, Note, Section, inputCls } from "./ui";

export function StepProspects({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  const [picked, setPicked] = useState<string | null>(null);
  const [mine, setMine] = useState({ title: "", question: "", trigger: "" });
  const [paste, setPaste] = useState("");
  const card = run.cards.find((c) => c.id === run.chosenCardId);
  const locked = Boolean(run.keptConfirmedAt);
  const baseline = run.ideas.filter((i) => i.source === "ai-plain");
  const prospects = run.ideas.filter((i) => i.source === "ai-draftday");

  const pts = useMemo(() => chartPoints(run), [run]);
  const court = useMemo(() => (run.novelty ? courtSvg(pts, { theme: "light", mu0: run.novelty.mu0, method: run.novelty.model }) : ""), [pts, run.novelty]);
  const strip = useMemo(() => (run.novelty ? stripSvg(pts) : ""), [pts, run.novelty]);
  const ranked = useMemo(() => rankedIdeas(run), [run]);

  const selectedId = (picked && ranked.rows.some((r) => r.id === picked) ? picked : null) ?? run.keptIds.find((id) => ranked.rows.some((r) => r.id === id)) ?? ranked.rows[0]?.id;
  const selected = run.ideas.find((i) => i.id === selectedId);
  const selZ = selectedId ? run.novelty?.points[selectedId]?.z : undefined;
  const canKeep = run.keptIds.length < MAX_KEEP;
  const keep = (id: string) => act("toggleKeep", { ideaId: id });
  const generating = busy === "generateProspects";

  const tile = (src: Source, label: string, sub: string) => {
    const m = ranked.means[src];
    return (
      <div className="rounded-xl border border-hair p-3">
        <div className="text-xs text-muted">{label}</div>
        <div className={`font-mono text-2xl font-bold tabular-nums ${src === "ai-plain" ? "text-muted" : src === "ai-draftday" ? "text-accent" : ""}`}>{m ? sig(m.mean) : "–"}</div>
        <div className="text-xs text-muted">{m ? `${sub} · ${m.n}` : sub}</div>
      </div>
    );
  };

  return (
    <Section eyebrow="Step 3 · Develop" title="Prospects">
      {/* one slim action bar */}
      <div className="flex flex-wrap items-center gap-2">
        {card ? (
          <span className="mr-auto text-sm">
            <span className="text-muted">Card · </span>
            <span className="font-semibold text-accent">{FAMILIES[card.family].label}:</span> {card.title}
          </span>
        ) : (
          <span className="mr-auto" />
        )}
        <Button busy={generating} disabled={locked || (ctx.status?.mode === "mock" && prospects.length > 0)} onClick={() => act("generateProspects")}>
          {prospects.length ? "Generate more" : "Generate prospects"}
        </Button>
        <Button kind="secondary" disabled={baseline.length < 2} busy={busy === "computeNovelty"} onClick={() => act("computeNovelty")}>
          Recompute σ
        </Button>
      </div>
      {generating ? <p className="text-sm text-muted">Running the plain-prompt baseline and the lanes, then measuring distances…</p> : null}
      {run.novelty?.note ? <Note tone="warn">{run.novelty.note}</Note> : null}

      {run.novelty ? (
        <div id="results" className="scroll-mt-20 space-y-4">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {tile("ai-plain", "The obvious", "plain AI")}
            {tile("ai-draftday", "Draft Day", "prospects")}
            {tile("human", "Mine", "my ideas")}
          </div>

          <div className="rounded-xl border border-hair p-4">
            <h3 className="font-bold">Where your ideas sit</h3>
            <p className="mb-2 text-sm text-muted">Right is further from what a plain prompt gives everyone. Click a dot.</p>
            <NoveltyMap data={ranked} selectedId={selectedId} onSelect={setPicked} keptIds={run.keptIds} />
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
            <div className="rounded-xl border border-hair p-4">
              <RankChart data={ranked} keptIds={run.keptIds} canKeep={canKeep} locked={locked} onKeep={keep} selectedId={selectedId} onSelect={setPicked} />
            </div>
            {selected && selZ !== undefined ? (
              <div className="lg:sticky lg:top-20 lg:self-start">
                <IdeaFocus idea={selected} z={selZ} baseline={ranked.baseline} kept={run.keptIds.includes(selected.id)} canKeep={canKeep} locked={locked} onKeep={() => keep(selected.id)} />
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-hair p-8 text-center text-sm text-muted">
          Press <strong className="text-ink">Generate prospects</strong>. Draft Day first asks the models the plain question to find “the obvious”, then pushes
          ideas through your card and measures how far each one lands.
        </div>
      )}

      {/* everything secondary, folded away */}
      <div className="divide-y divide-hair rounded-xl border border-hair text-sm">
        <details className="p-4">
          <summary className="cursor-pointer font-semibold">Add one of my ideas</summary>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act("addHumanIdea", mine)) setMine({ title: "", question: "", trigger: "" });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="mine-title">Idea (typed by me, never generated)</Label>
              <input id="mine-title" className={`${inputCls} mine`} value={mine.title} onChange={(e) => setMine({ ...mine, title: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mine-trigger">What triggered it</Label>
              <input id="mine-trigger" className={`${inputCls} mine`} value={mine.trigger} onChange={(e) => setMine({ ...mine, trigger: e.target.value })} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="mine-q">One-line question (optional)</Label>
              <input id="mine-q" className={`${inputCls} mine`} value={mine.question} onChange={(e) => setMine({ ...mine, question: e.target.value })} />
            </div>
            <div>
              <Button type="submit" busy={busy === "addHumanIdea"}>
                Add idea
              </Button>
            </div>
          </form>
        </details>

        <details className="p-4">
          <summary className="cursor-pointer font-semibold">
            The obvious: {baseline.length} plain-AI ideas <span className="font-normal text-muted">(the mean)</span>
          </summary>
          <p className="mt-2 text-muted">
            <q>Give me 10 sports-analytics research paper ideas.</q> run 3 times per lane, no brief
            {baseline.length ? <> · {[...new Set(baseline.map((b) => b.lane))].join(", ")}</> : null}.
          </p>
          {!baseline.some((b) => b.baselineRun) ? (
            <Button kind="secondary" className="mt-2" busy={busy === "runBaseline"} onClick={() => act("runBaseline")}>
              Run baseline now
            </Button>
          ) : null}
          <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {baseline.map((b) => (
              <li key={b.id} className="flex gap-2">
                <span className="w-10 shrink-0 font-mono text-xs text-muted">{b.code}</span>
                <span>{b.title}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-2">
            <Label htmlFor="paste">Paste my ordinary ChatGPT ideas (one per line, counted in the mean)</Label>
            <textarea id="paste" rows={3} className={inputCls} value={paste} onChange={(e) => setPaste(e.target.value)} />
            <Button
              kind="secondary"
              busy={busy === "pasteBaseline"}
              onClick={async () => {
                if (await act("pasteBaseline", { text: paste })) setPaste("");
              }}
            >
              Add as plain-AI ideas
            </Button>
          </div>
        </details>

        {run.novelty ? (
          <details className="p-4">
            <summary className="cursor-pointer font-semibold">
              Report figures <span className="font-normal text-muted">(court and strip chart, same as the export)</span>
            </summary>
            <p className="mt-2 text-xs text-muted">
              μ₀ = {run.novelty.mu0.toFixed(3)}, σ₀ = {run.novelty.sigma0.toFixed(3)}, n = {run.novelty.n} baseline ideas · {run.novelty.model}
            </p>
            <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
              <div className="chart" dangerouslySetInnerHTML={{ __html: court }} />
              <div className="self-start overflow-x-auto">
                <div className="chart min-w-140" dangerouslySetInnerHTML={{ __html: strip }} />
              </div>
            </div>
          </details>
        ) : null}
      </div>

      <Gate>
        {locked ? (
          <>
            <span>{run.keptIds.length} kept and confirmed.</span>
            <Button kind="secondary" onClick={() => act("reopenProspects")}>
              Reopen
            </Button>
            <Button onClick={() => go(4)}>Go to Proposal</Button>
          </>
        ) : (
          <>
            <span>
              Kept {run.keptIds.length} of {MAX_KEEP}. Scouts judge them blind.
            </span>
            <Button
              disabled={!run.keptIds.length}
              busy={busy === "confirmKeep"}
              onClick={async () => {
                if (await act("confirmKeep")) go(4);
              }}
            >
              Confirm keeps
            </Button>
          </>
        )}
      </Gate>
    </Section>
  );
}
