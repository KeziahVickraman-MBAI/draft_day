"use client";
import { useState } from "react";
import { formatWork } from "@/lib/openalex.ts";
import { latestJudgement } from "@/lib/steps.ts";
import type { Ctx } from "./DraftDay";
import { Button, Flagged, Gate, Section, Sigma, SourceChip } from "./ui";

export function StepPlan({ ctx }: { ctx: Ctx }) {
  const { run, act, busy } = ctx;
  const decided = Object.values(run.decisions).map((d) => ({ d, idea: run.ideas.find((i) => i.id === d.ideaId)! })).filter((x) => x.idea);
  const [pick, setPick] = useState<string>(run.planIdeaId || decided[0]?.idea.id || "");
  const plan = run.plan;
  const planIdea = plan ? run.ideas.find((i) => i.id === plan.ideaId) : undefined;
  const verifiedCount = plan ? plan.literature.filter((w) => plan.verified[w.openalexId]).length : 0;

  return (
    <Section eyebrow="Step 6 of 6 · Deliver" title="Plan: eight weeks and a literature map">
      <p className="max-w-2xl text-muted">
        Converge on one paper. The plan has pass/fail gates; the literature map is built only from works OpenAlex returned in this session. Tick
        each one after you have checked it against the original.
      </p>

      <div className="space-y-3 rounded-xl border border-hair p-4">
        <div className="text-sm font-semibold">Choose the idea to plan</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {decided.map(({ d, idea }) => {
            const j = latestJudgement(run, idea.id);
            return (
              <label key={idea.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${pick === idea.id ? "border-accent bg-accent/5" : "border-hair"}`}>
                <input type="radio" name="plan-idea" className="mt-1" checked={pick === idea.id} onChange={() => setPick(idea.id)} />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold">{idea.code}</span>
                    <span className={`font-semibold ${idea.source === "human" ? "mine" : ""}`}>{idea.title}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <SourceChip source={idea.source} />
                    <Sigma z={run.novelty?.points[idea.id]?.z} />
                    {j ? <span>{j.total}/30</span> : null}
                    <span>{d.kind}</span>
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <Button disabled={!pick} busy={busy === "makePlan"} onClick={() => act("makePlan", { ideaId: pick })}>
          {plan && plan.ideaId === pick ? "Rebuild plan" : "Build the plan"}
        </Button>
      </div>

      {plan && planIdea ? (
        <>
          <h3 id="plan" className="scroll-mt-20 text-xl font-bold">
            {planIdea.code} · <span className={planIdea.source === "human" ? "mine" : ""}>{planIdea.title}</span>
          </h3>
          <div className="overflow-x-auto rounded-xl border border-hair">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-wash text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="p-3">Week</th>
                  <th className="p-3">Task</th>
                  <th className="p-3">Pass gate</th>
                  <th className="p-3">If it fails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hair">
                {plan.weeks.map((w) => (
                  <tr key={w.week} className="align-top">
                    <td className="p-3 font-mono font-bold">{w.week}</td>
                    <td className="p-3"><Flagged text={w.task} /></td>
                    <td className="p-3"><Flagged text={w.pass} /></td>
                    <td className="p-3"><Flagged text={w.fail} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 rounded-xl border border-hair p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-lg font-bold">Literature map (OpenAlex only)</h4>
              <span className="text-sm text-muted">
                {verifiedCount} of {plan.literature.length} verified by me
              </span>
            </div>
            <p className="text-xs text-muted">Search terms suggested by the model: {plan.searchTerms.map((t) => `“${t}”`).join(", ") || "none"}</p>
            {plan.literature.length ? (
              <ul className="space-y-2">
                {plan.literature.map((w) => (
                  <li key={w.openalexId} className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      aria-label={`Verified: ${w.title}`}
                      className="mt-1 size-4"
                      checked={Boolean(plan.verified[w.openalexId])}
                      onChange={(e) => act("verifySource", { openalexId: w.openalexId, checked: e.target.checked })}
                    />
                    <span>
                      {formatWork(w)}{" "}
                      <a className="text-accent underline" href={w.doi || w.openalexId} target="_blank" rel="noreferrer">
                        open
                      </a>
                      {!plan.verified[w.openalexId] ? <span className="ml-2 text-[11px] font-semibold uppercase text-amber-800">not yet checked</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">
                {plan.literatureStatus === "offline" ? "OpenAlex was unreachable, so the map is empty. Nothing is invented; rebuild when online." : "OpenAlex returned no works for these terms."}
              </p>
            )}
          </div>

          <Gate>
            <span>
              {plan.literature.length && verifiedCount === plan.literature.length
                ? "Every source verified. Export the run from the panel below."
                : "Verify every source by hand before you cite it."}
            </span>
          </Gate>
        </>
      ) : null}
    </Section>
  );
}
