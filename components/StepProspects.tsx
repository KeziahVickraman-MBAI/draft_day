"use client";
import { useMemo, useState } from "react";
import { FAMILIES } from "@/config/cards.ts";
import { chartPoints, courtSvg, rankedIdeas, stripSvg } from "@/lib/charts.ts";
import { MAX_KEEP } from "@/lib/steps.ts";
import type { Idea, Source } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { RankChart } from "./RankChart";
import { Button, Gate, Label, Note, Section, Sigma, SourceChip, inputCls } from "./ui";

const TABS: { src: Source; label: string }[] = [
  { src: "ai-draftday", label: "Draft Day prospects (P)" },
  { src: "human", label: "My ideas (H)" },
  { src: "ai-plain", label: "Plain AI, the mean (A)" },
];

export function StepProspects({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  const [tab, setTab] = useState<Source>("ai-draftday");
  const [sortByZ, setSortByZ] = useState(true);
  const [mine, setMine] = useState({ title: "", question: "", trigger: "" });
  const [paste, setPaste] = useState("");
  const card = run.cards.find((c) => c.id === run.chosenCardId);
  const locked = Boolean(run.keptConfirmedAt);
  const baseline = run.ideas.filter((i) => i.source === "ai-plain");
  const prospects = run.ideas.filter((i) => i.source === "ai-draftday");
  const z = (i: Idea) => run.novelty?.points[i.id]?.z;

  const list = useMemo(() => {
    const xs = run.ideas.filter((i) => i.source === tab);
    return sortByZ && run.novelty ? [...xs].sort((a, b) => (z(b) ?? -99) - (z(a) ?? -99)) : xs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, tab, sortByZ]);

  const pts = useMemo(() => chartPoints(run), [run]);
  const court = useMemo(() => (run.novelty ? courtSvg(pts, { theme: "light", mu0: run.novelty.mu0, method: run.novelty.model }) : ""), [pts, run.novelty]);
  const strip = useMemo(() => (run.novelty ? stripSvg(pts) : ""), [pts, run.novelty]);
  const ranked = useMemo(() => rankedIdeas(run), [run]);

  const generating = busy === "generateProspects";

  return (
    <Section eyebrow="Step 3 · Develop" title="Prospects">
      <p className="max-w-2xl text-muted">
        Models generate ideas pushed through your card. Each idea gets a novelty index: how many baseline standard deviations it sits from the
        plain-prompt mean. Source chips are shown to you only; the scouts never see them.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-hair p-4">
          <h3 className="text-lg font-bold">1. The mean (baseline)</h3>
          <p className="text-sm text-muted">
            The plain prompt <q>Give me 10 sports-analytics research paper ideas.</q> run 3 times per lane, with no brief.
          </p>
          <p className="text-sm">
            {baseline.length ? (
              <>
                <strong>{baseline.length}</strong> plain-AI ideas from {[...new Set(baseline.map((b) => b.lane))].join(", ")}.
              </>
            ) : (
              "Not run yet. It runs automatically before the first prospects."
            )}
          </p>
          {!baseline.some((b) => b.baselineRun) ? (
            <Button kind="secondary" busy={busy === "runBaseline"} onClick={() => act("runBaseline")}>
              Run baseline now
            </Button>
          ) : null}
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">Paste my ordinary ChatGPT ideas (essay 2.1)</summary>
            <div className="mt-2 space-y-2">
              <textarea rows={4} className={inputCls} placeholder="One idea per line, e.g. 1. Match outcome prediction — Can ML beat the odds?" value={paste} onChange={(e) => setPaste(e.target.value)} />
              <Button
                kind="secondary"
                busy={busy === "pasteBaseline"}
                onClick={async () => {
                  if (await act("pasteBaseline", { text: paste })) setPaste("");
                }}
              >
                Add as plain-AI ideas
              </Button>
              <p className="text-xs text-muted">Labelled lane “chatgpt (pasted)” and counted in the mean. Press “Recompute σ” afterwards.</p>
            </div>
          </details>
        </div>

        <div className="space-y-3 rounded-xl border border-hair p-4">
          <h3 className="text-lg font-bold">2. Push through the card</h3>
          {card ? (
            <p className="text-sm">
              <span className="font-semibold text-accent">{FAMILIES[card.family].label}:</span> <strong>{card.title}.</strong> {card.prompt}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button busy={generating} disabled={locked || (ctx.status?.mode === "mock" && prospects.length > 0)} onClick={() => act("generateProspects")}>
              {prospects.length ? "Generate more" : "Generate prospects"}
            </Button>
            <Button kind="secondary" disabled={baseline.length < 2} busy={busy === "computeNovelty"} onClick={() => act("computeNovelty")}>
              Recompute σ
            </Button>
          </div>
          {ctx.status?.mode === "mock" && prospects.length ? <p className="text-xs text-muted">Sample mode deals the 12 scripted prospects once. Add a key for more.</p> : null}
          {generating ? <p className="text-sm text-muted">Running the baseline and the lanes, then measuring distances…</p> : null}
          {run.novelty ? (
            <p className="text-xs text-muted">
              μ₀ = {run.novelty.mu0.toFixed(3)}, σ₀ = {run.novelty.sigma0.toFixed(3)}, n = {run.novelty.n} baseline ideas · {run.novelty.model}
            </p>
          ) : null}
        </div>
      </div>

      {run.novelty?.note ? <Note tone="warn">{run.novelty.note}</Note> : null}

      {run.novelty ? (
        <div id="results" className="scroll-mt-20">
          <RankChart
            data={ranked}
            keptIds={run.keptIds}
            canKeep={run.keptIds.length < MAX_KEEP}
            locked={locked}
            onKeep={(id) => act("toggleKeep", { ideaId: id })}
          />
        </div>
      ) : null}

      {run.novelty ? (
        <details className="rounded-xl border border-hair p-4">
          <summary className="cursor-pointer font-semibold">
            Report figures: court chart and strip chart <span className="font-normal text-muted">(the same figures as the export)</span>
          </summary>
          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
            <figure>
              <div className="chart" dangerouslySetInnerHTML={{ __html: court }} />
              <figcaption className="mt-2 text-xs text-muted">Court chart (cover). Distance from the crosshair is σ; direction only separates topics. Hover a dot for its idea.</figcaption>
            </figure>
            <figure className="self-start overflow-x-auto">
              <div className="chart min-w-[560px]" dangerouslySetInnerHTML={{ __html: strip }} />
              <figcaption className="mt-2 text-xs text-muted">Strip chart (report Figure 5). Gold tick = group mean.</figcaption>
            </figure>
          </div>
        </details>
      ) : null}

      <div className="space-y-3">
        <h3 className="text-lg font-bold">All ideas, with details</h3>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" className="flex flex-wrap gap-1 rounded-lg bg-wash p-1">
            {TABS.map((t) => (
              <button
                key={t.src}
                role="tab"
                type="button"
                aria-selected={tab === t.src}
                onClick={() => setTab(t.src)}
                className={`rounded-md px-3 py-1.5 text-sm ${tab === t.src ? "bg-white font-semibold shadow-sm" : "text-muted"}`}
              >
                {t.label} · {run.ideas.filter((i) => i.source === t.src).length}
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={sortByZ} onChange={(e) => setSortByZ(e.target.checked)} /> sort by σ
          </label>
        </div>

        <ul className="divide-y divide-hair rounded-xl border border-hair">
          {list.length === 0 ? <li className="p-6 text-center text-sm text-muted">Nothing here yet.</li> : null}
          {list.map((i) => {
            const kept = run.keptIds.includes(i.id);
            const keepable = i.source !== "ai-plain";
            return (
              <li key={i.id} className={`flex flex-col gap-2 p-3 sm:flex-row sm:items-start ${kept ? "bg-accent/5" : ""}`}>
                <div className="flex shrink-0 items-center gap-2 sm:w-28 sm:flex-col sm:items-start">
                  <span className="font-mono text-sm font-bold">{i.code}</span>
                  <Sigma z={z(i)} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-semibold ${i.source === "human" ? "mine" : ""}`}>{i.title}</span>
                    <SourceChip source={i.source} lane={i.lane} />
                    {i.parked ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">parked: {i.parked}</span> : null}
                  </div>
                  {i.question !== i.title ? <p className={`text-sm text-ink/80 ${i.source === "human" ? "mine" : ""}`}>{i.question}</p> : null}
                  {i.method || i.data ? (
                    <p className="mt-1 text-xs text-muted">
                      {i.method ? <>Method: {i.method}. </> : null}
                      {i.data ? <>Data to check: {i.data}. </> : null}
                      {i.growsFrom ? <>Grows from: {i.growsFrom}.</> : null}
                    </p>
                  ) : null}
                  {i.trigger ? <p className="mt-1 text-xs text-muted">Triggered by: {i.trigger}</p> : null}
                  <p className="mt-1 text-[11px] text-muted">lane: {i.lane}</p>
                </div>
                {keepable ? (
                  <Button kind={kept ? "primary" : "secondary"} disabled={locked || (!kept && run.keptIds.length >= MAX_KEEP)} onClick={() => act("toggleKeep", { ideaId: i.id })} className="sm:w-24">
                    {kept ? "Kept" : "Keep"}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>

        {tab === "human" ? (
          <form
            className="grid gap-3 rounded-xl border border-hair p-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act("addHumanIdea", mine)) setMine({ title: "", question: "", trigger: "" });
            }}
          >
            <div className="sm:col-span-2 text-sm font-semibold">Add one of my ideas (typed by me, never generated)</div>
            <div className="space-y-1.5">
              <Label htmlFor="mine-title">Idea</Label>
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
              Keep up to {MAX_KEEP} (you have {run.keptIds.length}). You can keep your own ideas too; the scouts judge them blind.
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
