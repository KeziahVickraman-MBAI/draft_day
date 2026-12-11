"use client";
import { useState } from "react";
import { SCOUTS } from "@/config/scouts.ts";
import { formatWork } from "@/lib/openalex.ts";
import { latestJudgement } from "@/lib/steps.ts";
import type { Idea } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { Button, Flagged, Gate, Label, Section, Sigma, SourceChip, inputCls } from "./ui";

function ScoutPanel({ ctx, idea }: { ctx: Ctx; idea: Idea }) {
  const { run, act, busy, go } = ctx;
  const js = run.judgements.filter((j) => j.ideaId === idea.id);
  const j = latestJudgement(run, idea.id);
  const prev = js.length > 1 ? js[js.length - 2] : undefined;
  const decision = run.decisions[idea.id];
  const [reason, setReason] = useState("");
  const [showClosest, setShowClosest] = useState(false);
  const judging = busy === `judge:${idea.id}`;

  const judgeNow = async () => {
    await act("judge", { ideaId: idea.id });
  };

  return (
    <article className="space-y-4 rounded-xl border border-hair p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold">{idea.code}</span>
        <h3 className={`text-xl font-bold ${idea.source === "human" ? "mine" : ""}`}>{idea.title}</h3>
        <SourceChip source={idea.source} lane={idea.lane} />
        <Sigma z={run.novelty?.points[idea.id]?.z} />
        <span className="ml-auto text-xs text-muted">Scouts see only the design text, never the source.</span>
      </header>

      {!j ? (
        <Button busy={busy === "judge" || judging} onClick={judgeNow}>
          Send to the scouts
        </Button>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <div>
              <span className="font-display text-4xl font-bold tabular-nums">{j.total}</span>
              <span className="text-muted"> / 30</span>
            </div>
            <div className="text-sm text-muted">
              Rigour + Feasibility + Usefulness − Reviewer 2 · round {j.round}
              {prev ? <> · previous round {prev.total}</> : null}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {SCOUTS.map((s) => {
              const r = j.reviews.find((x) => x.scout === s.id)!;
              const r2 = s.id === "reviewer2";
              return (
                <div key={s.id} className="flex flex-col gap-2 rounded-lg border border-hair p-3">
                  <div className="flex items-center gap-2">
                    <span className={`grid size-8 place-items-center rounded-md text-xs font-bold ${r2 ? "bg-ink text-white" : "bg-accent/10 text-accent"}`}>{s.initial}</span>
                    <div>
                      <div className="text-sm font-bold leading-tight">{s.name}</div>
                      <div className="text-[11px] text-accent">{s.lens}</div>
                    </div>
                    <div className="ml-auto font-display text-2xl font-bold tabular-nums">{r2 ? `−${r.score}` : r.score}</div>
                  </div>
                  <p className="text-sm">
                    <Flagged text={r.reason} />
                  </p>
                  <p className="text-xs">
                    <span className="font-semibold">Change: </span>
                    <Flagged text={r.change} />
                  </p>
                  <p className="text-xs">
                    <span className="font-semibold">Question: </span>
                    <Flagged text={r.question} />
                  </p>
                </div>
              );
            })}
          </div>

          <div className="rounded-lg bg-wash p-3 text-sm">
            <button type="button" className="font-semibold text-accent" onClick={() => setShowClosest((v) => !v)}>
              {showClosest ? "Hide" : "Show"} Reviewer 2&apos;s five closest works (OpenAlex)
            </button>
            {showClosest ? (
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
            ) : null}
          </div>

          {decision ? (
            <Gate>
              <span>
                You chose to <strong>{decision.kind}</strong>: <span className="mine">{decision.reason}</span>
              </span>
              <Button kind="secondary" busy={judging || busy === "judge"} onClick={judgeNow}>
                Re-judge after rework
              </Button>
              <Button onClick={() => go(6)}>Plan this one</Button>
            </Gate>
          ) : (
            <div className="space-y-2 rounded-lg border border-accent/30 bg-accent/5 p-3">
              <Label htmlFor={`reason-${idea.id}`}>Your call: accept or override the scouts, with a reason</Label>
              <textarea id={`reason-${idea.id}`} rows={2} className={`${inputCls} mine`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why?" />
              <div className="flex flex-wrap gap-2">
                <Button disabled={!reason.trim()} busy={busy === "decide"} onClick={() => act("decide", { ideaId: idea.id, kind: "accept", reason })}>
                  Accept
                </Button>
                <Button kind="secondary" disabled={!reason.trim()} busy={busy === "decide"} onClick={() => act("decide", { ideaId: idea.id, kind: "override", reason })}>
                  Override
                </Button>
                <Button kind="ghost" busy={busy === "judge"} onClick={judgeNow}>
                  I reworked the proposal: re-judge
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
  const { run } = ctx;
  const kept = run.keptIds.map((id) => run.ideas.find((i) => i.id === id)!).filter((i) => i && run.proposals[i.id]);
  return (
    <Section eyebrow="Step 5 · Deliver" title="Scouts: four reviewers, blind">
      <p className="max-w-2xl text-muted">
        Each scout scores 1–10 against written anchors. Reviewer 2 searches OpenAlex, shows the five closest works and subtracts 0–10, and must
        subtract something when novelty is below 1σ. Disagreement is shown, never averaged away.
      </p>
      <div id="verdicts" className="scroll-mt-20 space-y-6">
        {kept.map((i) => (
          <ScoutPanel key={i.id} ctx={ctx} idea={i} />
        ))}
      </div>
    </Section>
  );
}
