"use client";
import { useState } from "react";
import { SCOUTS } from "@/config/scouts.ts";
import { formatWork } from "@/lib/openalex.ts";
import { latestJudgement } from "@/lib/steps.ts";
import type { Idea, Judgement } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { Button, Flagged, Gate, Label, Section, Sigma, SourceChip, inputCls } from "./ui";

const SHADE: Record<string, string> = { methodologist: "bg-accent", data: "bg-accent/70", coach: "bg-accent-light" };

/** Rigour + feasibility + usefulness out of 30, with Reviewer 2's penalty cut off the end. */
function ScoreBar({ j, compact = false }: { j: Judgement; compact?: boolean }) {
  const parts = SCOUTS.filter((s) => s.id !== "reviewer2").map((s) => ({ s, v: j.reviews.find((r) => r.scout === s.id)?.score ?? 0 }));
  const sum = parts.reduce((a, p) => a + p.v, 0);
  const pen = Math.min(sum, j.reviews.find((r) => r.scout === "reviewer2")?.score ?? 0);
  return (
    <div className={`relative flex overflow-hidden rounded-md bg-wash ${compact ? "h-2" : "h-7"}`}>
      {parts.map(({ s, v }) => (
        <div key={s.id} className={`${SHADE[s.id]} flex items-center justify-center border-r-2 border-white text-[11px] font-semibold text-white`} style={{ width: `${(v / 30) * 100}%` }}>
          {compact ? null : `${s.lens[0]} ${v}`}
        </div>
      ))}
      {pen ? (
        <div
          className="absolute inset-y-0 flex items-center justify-center border-2 border-dashed border-ink bg-white/85 text-[11px] font-semibold"
          style={{ left: `${((sum - pen) / 30) * 100}%`, width: `${(pen / 30) * 100}%` }}
          title={`Reviewer 2 subtracts ${pen}`}
        >
          {compact ? null : `−${pen}`}
        </div>
      ) : null}
    </div>
  );
}

function Meter({ v, ink }: { v: number; ink?: boolean }) {
  return (
    <div className="flex gap-0.5" aria-label={`${v} of 10`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={`h-1.5 flex-1 rounded-sm ${i < v ? (ink ? "bg-ink" : "bg-accent") : "bg-hair"}`} />
      ))}
    </div>
  );
}

function ScoutPanel({ ctx, idea }: { ctx: Ctx; idea: Idea }) {
  const { run, act, busy, go } = ctx;
  const js = run.judgements.filter((j) => j.ideaId === idea.id);
  const j = latestJudgement(run, idea.id);
  const prev = js.length > 1 ? js[js.length - 2] : undefined;
  const decision = run.decisions[idea.id];
  const [reason, setReason] = useState("");
  const judging = busy === "judge";
  const judgeNow = () => act("judge", { ideaId: idea.id });

  return (
    <article className="space-y-5 rounded-xl border border-hair p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold">{idea.code}</span>
        <h3 className={`text-xl font-bold ${idea.source === "human" ? "mine" : ""}`}>{idea.title}</h3>
        <SourceChip source={idea.source} lane={idea.lane} />
        <Sigma z={run.novelty?.points[idea.id]?.z} />
      </header>

      {!j ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-hair p-6">
          <span className="mr-auto text-sm text-muted">The scouts see only the design text, never who wrote it.</span>
          <Button busy={judging} onClick={judgeNow}>
            Send to the scouts
          </Button>
        </div>
      ) : (
        <>
          {/* the total, and how it is built */}
          <div className="space-y-2">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-5xl font-bold tabular-nums">{j.total}</span>
              <span className="text-muted">/ 30</span>
              {prev ? (
                <span className={`text-sm font-semibold ${j.total > prev.total ? "text-accent" : j.total < prev.total ? "text-ink" : "text-muted"}`}>
                  {j.total === prev.total ? `Same as round ${prev.round}` : `${j.total > prev.total ? "+" : "−"}${Math.abs(j.total - prev.total)} since round ${prev.round}`}
                </span>
              ) : null}
            </div>
            <ScoreBar j={j} />
            <p className="text-xs text-muted">Rigour + Feasibility + Usefulness, minus Reviewer 2 (dashed). Disagreement is shown, not averaged.</p>
          </div>

          {/* four scouts, short */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {SCOUTS.map((s) => {
              const r = j.reviews.find((x) => x.scout === s.id)!;
              const r2 = s.id === "reviewer2";
              return (
                <div key={s.id} className="flex flex-col gap-2 rounded-lg border border-hair p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold leading-tight">{s.name}</div>
                      <div className="text-[11px] text-muted">{s.lens}</div>
                    </div>
                    <div className="font-display text-2xl font-bold tabular-nums">{r2 ? `−${r.score}` : r.score}</div>
                  </div>
                  <Meter v={r.score} ink={r2} />
                  <p className="line-clamp-3 text-sm" title={r.reason}>
                    <Flagged text={r.reason} />
                  </p>
                  <details className="text-xs">
                    <summary className="cursor-pointer font-semibold text-accent">Change and question</summary>
                    <p className="mt-1">
                      <span className="font-semibold">Change: </span>
                      <Flagged text={r.change} />
                    </p>
                    <p className="mt-1">
                      <span className="font-semibold">Question: </span>
                      <Flagged text={r.question} />
                    </p>
                  </details>
                </div>
              );
            })}
          </div>

          <details className="rounded-lg bg-wash p-3 text-sm">
            <summary className="cursor-pointer font-semibold">
              Reviewer 2&apos;s closest works <span className="font-normal text-muted">(OpenAlex · {j.closest.length})</span>
            </summary>
            <div className="mt-2 space-y-1">
              <p className="text-xs text-muted">Search: “{j.literatureQuery}”</p>
              {j.closest.length ? (
                <ol className="list-decimal space-y-1 pl-5">
                  {j.closest.map((w) => (
                    <li key={w.openalexId}>
                      {formatWork(w)}{" "}
                      <a className="text-accent underline" href={w.doi || w.openalexId} target="_blank" rel="noreferrer">
                        open
                      </a>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-muted">
                  {j.literatureStatus === "offline" ? "OpenAlex was unreachable, so no works are shown (none are invented)." : "OpenAlex returned no works for this search."}
                </p>
              )}
            </div>
          </details>

          {decision ? (
            <Gate>
              <span>
                You chose to <strong>{decision.kind}</strong>: <span className="mine">{decision.reason}</span>
              </span>
              <Button kind="secondary" busy={judging} onClick={judgeNow}>
                Re-judge after rework
              </Button>
              <Button onClick={() => go(6)}>Plan this one</Button>
            </Gate>
          ) : (
            <div className="sticky bottom-3 z-10 space-y-2 rounded-lg border border-accent/30 bg-blue-50 p-3 shadow-md">
              <Label htmlFor={`reason-${idea.id}`}>Your call: accept or override, with a reason</Label>
              <textarea id={`reason-${idea.id}`} rows={2} className={`${inputCls} mine`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why?" />
              <div className="flex flex-wrap gap-2">
                <Button disabled={!reason.trim()} busy={busy === "decide"} onClick={() => act("decide", { ideaId: idea.id, kind: "accept", reason })}>
                  Accept
                </Button>
                <Button kind="secondary" disabled={!reason.trim()} busy={busy === "decide"} onClick={() => act("decide", { ideaId: idea.id, kind: "override", reason })}>
                  Override
                </Button>
                <Button kind="ghost" busy={judging} onClick={judgeNow}>
                  I reworked it: re-judge
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}

export function StepScouts({ ctx }: { ctx: Ctx }) {
  const { run, act, busy } = ctx;
  const kept = run.keptIds.map((id) => run.ideas.find((i) => i.id === id)!).filter((i) => i && run.proposals[i.id]);
  const [sel, setSel] = useState<string | undefined>();
  const selected = kept.find((i) => i.id === sel) ?? kept[0];
  const unjudged = kept.filter((i) => !latestJudgement(run, i.id));
  const [all, setAll] = useState(false);

  const judgeAll = async () => {
    setAll(true);
    for (const i of unjudged) if (!(await act("judge", { ideaId: i.id }))) break;
    setAll(false);
  };

  return (
    <Section eyebrow="Step 5 of 6 · Deliver" title="Scouts">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted">Four reviewers score each design blind. Reviewer 2 checks OpenAlex and subtracts for closeness.</p>
        {unjudged.length > 1 ? (
          <Button kind="secondary" busy={all} disabled={Boolean(busy)} onClick={judgeAll}>
            Send all {unjudged.length} to the scouts
          </Button>
        ) : null}
      </div>

      {/* scoreboard: every kept idea on one scale; click to open */}
      {kept.length > 1 ? (
        <div className="rounded-xl border border-hair p-2">
          {kept.map((i) => {
            const j = latestJudgement(run, i.id);
            const on = i.id === selected?.id;
            const d = run.decisions[i.id];
            return (
              <button
                key={i.id}
                type="button"
                onClick={() => setSel(i.id)}
                className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-left sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto] ${on ? "bg-wash" : "hover:bg-wash/60"}`}
              >
                <span className="min-w-0 truncate text-sm sm:col-start-1 sm:row-start-1">
                  <span className="mr-1.5 font-mono text-xs font-bold">{i.code}</span>
                  <span className={i.source === "human" ? "mine" : ""}>{i.title}</span>
                </span>
                <span className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">{j ? <ScoreBar j={j} compact /> : <span className="text-xs text-muted">not judged yet</span>}</span>
                <span className="text-right font-mono text-sm font-bold tabular-nums sm:col-start-3 sm:row-start-1">
                  {j ? j.total : "–"}
                  {d ? <span className="ml-1.5 font-sans text-[11px] font-normal text-muted">{d.kind}ed</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div id="verdicts" className="scroll-mt-20">
        {selected ? <ScoutPanel key={selected.id} ctx={ctx} idea={selected} /> : <p className="text-sm text-muted">No designs yet. Draft them on the Proposal step.</p>}
      </div>
    </Section>
  );
}
