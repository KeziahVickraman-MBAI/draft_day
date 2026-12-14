"use client";
import { useEffect, useMemo, useState } from "react";
import { onTabRequest, takeTab } from "@/lib/nav.ts";
import { FAMILIES } from "@/config/cards.ts";
import { chartPoints, courtSvg, rankedIdeas, sig, stripSvg } from "@/lib/charts.ts";
import { LOW_CONFIDENCE_WORDS } from "@/lib/novelty.ts";
import { MAX_KEEP } from "@/lib/steps.ts";
import type { Ctx } from "./DraftDay";
import { IdeaFocus } from "./IdeaFocus";
import { NoveltyMap } from "./NoveltyMap";
import { PickList, type Tab } from "./PickList";
import { Button, Gate, Label, Note, Section, inputCls } from "./ui";

export function StepProspects({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  // the Essay evidence panel can ask for the Mine tab ("Write the questions")
  const [tab, setTab] = useState<Tab>(() => takeTab() ?? "ai-draftday");
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(
    () =>
      onTabRequest((t) => {
        setTab(t);
        setOpenId(null);
      }),
    [],
  );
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

  const inTab = [...ranked.rows.filter((r) => r.source === tab).map((r) => r.id), ...(tab === "human" ? ranked.unscored.map((u) => u.id) : [])];
  // desktop side panel: the opened idea, else the top of the current tab
  const selectedId = (openId && run.ideas.some((i) => i.id === openId) ? openId : null) ?? inTab[0];
  const selected = run.ideas.find((i) => i.id === selectedId);
  const zOf = (id: string) => run.novelty?.points[id]?.z;

  const kept = run.keptIds.map((id) => run.ideas.find((i) => i.id === id)).filter((i) => i !== undefined);
  const need = Math.min(MAX_KEEP, ranked.rows.length + kept.filter((i) => !ranked.rows.some((r) => r.id === i.id)).length);
  const left = Math.max(0, need - kept.length);
  const canPick = kept.length < MAX_KEEP;
  const pick = (id: string) => act("toggleKeep", { ideaId: id });
  const generating = busy === "generateProspects";
  const mockDone = ctx.status?.mode === "mock" && prospects.length > 0;

  const openFromChart = (id: string) => {
    const src = run.ideas.find((i) => i.id === id)?.source;
    if (src === "ai-draftday" || src === "human") setTab(src);
    setOpenId(id);
    // on phones the detail opens inside the list: bring that row into view
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setTimeout(() => document.getElementById(`row-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    }
  };

  const detail = (id: string) => {
    const idea = run.ideas.find((i) => i.id === id);
    if (!idea) return null;
    return (
      <IdeaFocus
        idea={idea}
        z={zOf(id)}
        baseline={ranked.baseline}
        kept={run.keptIds.includes(id)}
        canPick={canPick}
        locked={locked}
        onPick={() => pick(id)}
        onSaveQuestion={(q) => act("setQuestion", { ideaId: id, question: q })}
        saving={busy === "setQuestion"}
      />
    );
  };

  const mean = (src: "ai-draftday" | "human") => ranked.means[src];

  return (
    <Section eyebrow="Step 3 of 6 · Develop" title="Prospects">
      <p className="-mt-2 max-w-2xl text-[15px] leading-relaxed">
        <strong>Pick 4 ideas to send to the scouts.</strong> <span className="text-muted">Further right means further from what a plain prompt gives everyone.</span>
      </p>

      {/* one slim action bar: the only primary button here is “Generate prospects” before there are any */}
      <div className="flex flex-wrap items-center gap-2">
        {card ? (
          <span className="mr-auto text-sm">
            <span className="text-muted">Card · </span>
            <span className="font-semibold text-accent">{FAMILIES[card.family].label}:</span> {card.title}
          </span>
        ) : (
          <span className="mr-auto" />
        )}
        {!prospects.length ? (
          <Button busy={generating} disabled={locked} onClick={() => act("generateProspects")}>
            Generate prospects
          </Button>
        ) : !mockDone ? (
          <Button kind="secondary" busy={generating} disabled={locked} onClick={() => act("generateProspects")}>
            Generate more
          </Button>
        ) : null}
      </div>
      {generating ? <p className="text-sm text-muted">Running the plain-prompt baseline and the lanes, then measuring distances…</p> : null}
      {run.novelty?.note ? <Note tone="warn">{run.novelty.note}</Note> : null}

      {run.novelty ? (
        <div id="results" className="scroll-mt-20 space-y-4">
          <div className="rounded-xl border border-hair p-3 sm:p-4">
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4">
              <h3 className="font-bold">Where your ideas sit</h3>
              <p className="text-xs text-muted">
                Average: Draft Day {mean("ai-draftday") ? sig(mean("ai-draftday")!.mean) : "–"} · Mine {mean("human") ? sig(mean("human")!.mean) : "–"}
              </p>
            </div>
            <p className="mb-2 text-sm text-muted">Tap a code to see the idea.</p>
            <NoveltyMap data={ranked} selectedId={selectedId} onSelect={openFromChart} keptIds={run.keptIds} />
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
            <PickList
              data={ranked}
              tab={tab}
              onTab={(t) => {
                setTab(t);
                setOpenId(null);
              }}
              keptIds={run.keptIds}
              canPick={canPick}
              locked={locked}
              onPick={pick}
              openId={openId ?? undefined}
              onOpen={(id) => setOpenId(openId === id ? null : id)}
              detail={detail}
            />
            {selected ? (
              <div className="hidden lg:sticky lg:top-20 lg:block lg:max-h-[calc(100vh-11rem)] lg:self-start lg:overflow-y-auto">{detail(selected.id)}</div>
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
              <Label htmlFor="mine-q">One-sentence research question (needed for a score)</Label>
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
              How it is scored <span className="font-normal text-muted">(report figures, recompute σ)</span>
            </summary>
            <p className="mt-2 text-xs text-muted">
              μ₀ = {run.novelty.mu0.toFixed(3)}, σ₀ = {run.novelty.sigma0.toFixed(3)}, n = {run.novelty.n} baseline ideas · {run.novelty.model}. Every idea is
              scored on its title plus its one-sentence question; my ideas without a question are not scored, and scores from under{" "}
              {LOW_CONFIDENCE_WORDS} words are marked low confidence.
            </p>
            <Button kind="secondary" className="mt-2" disabled={baseline.length < 2 || locked} busy={busy === "computeNovelty"} onClick={() => act("computeNovelty")}>
              Recompute σ
            </Button>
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
            <span className="min-w-0 flex-1">
              <strong>{kept.map((i) => i.code).join(", ")}</strong> sent to the scouts.
            </span>
            <Button kind="secondary" onClick={() => act("reopenProspects")}>
              Reopen
            </Button>
            <Button onClick={() => go(4)}>Go to Proposal</Button>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1" aria-live="polite">
              {kept.length ? <strong>{kept.map((i) => i.code).join(", ")}</strong> : <span>Nothing picked yet</span>}
              {left ? <span className="text-muted">{kept.length ? ", " : " · "}{left} more to pick</span> : <span className="text-muted"> · ready</span>}
              <span className="hidden text-xs text-muted sm:block">Each gets a one-page proposal, then the scouts judge it blind.</span>
            </span>
            <Button
              disabled={kept.length < need || need === 0}
              busy={busy === "confirmKeep"}
              onClick={async () => {
                if (await act("confirmKeep")) go(4);
              }}
            >
              Send to scouts
            </Button>
          </>
        )}
      </Gate>
    </Section>
  );
}
