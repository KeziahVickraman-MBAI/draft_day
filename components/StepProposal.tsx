"use client";
import { useEffect, useState } from "react";
import { hasUnverified } from "@/lib/citations.ts";
import type { Idea, Proposal } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { Button, Flagged, Gate, Label, Section, Sigma, SourceChip, inputCls } from "./ui";

const FIELDS: { key: "question" | "data" | "identification" | "contribution" | "threat"; label: string }[] = [
  { key: "question", label: "Question" },
  { key: "data", label: "Data" },
  { key: "identification", label: "Identification strategy" },
  { key: "contribution", label: "Contribution" },
  { key: "threat", label: "Biggest threat" },
];

function ProposalCard({ ctx, idea, p }: { ctx: Ctx; idea: Idea; p: Proposal }) {
  const { act, busy, run } = ctx;
  const [draft, setDraft] = useState(p);
  useEffect(() => setDraft(p), [p]);
  const dirty = FIELDS.some((f) => draft[f.key] !== p[f.key]);
  const flagged = FIELDS.filter((f) => hasUnverified(draft[f.key]));

  return (
    <article className="space-y-4 rounded-xl border border-hair p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold">{idea.code}</span>
        <h3 className={`text-xl font-bold ${idea.source === "human" ? "mine" : ""}`}>{idea.title}</h3>
        <SourceChip source={idea.source} lane={idea.lane} />
        <Sigma z={run.novelty?.points[idea.id]?.z} />
        {p.editedByMe ? <span className="text-xs text-muted">edited by me</span> : null}
      </header>
      <div className="grid gap-4">
        {FIELDS.map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={`${idea.id}-${f.key}`}>{f.label}</Label>
            <textarea id={`${idea.id}-${f.key}`} rows={3} className={inputCls} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
          </div>
        ))}
      </div>
      {flagged.length ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
          <p className="font-semibold text-amber-950">Possible citations that did not come from OpenAlex (unverified):</p>
          {flagged.map((f) => (
            <p key={f.key} className="mt-1">
              <span className="font-semibold">{f.label}:</span> <Flagged text={draft[f.key]} />
            </p>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button kind="secondary" disabled={!dirty} busy={busy === "editProposal"} onClick={() => act("editProposal", { ideaId: idea.id, fields: draft })}>
          Save edits
        </Button>
        {dirty ? (
          <Button kind="ghost" onClick={() => setDraft(p)}>
            Discard
          </Button>
        ) : null}
      </div>
    </article>
  );
}

export function StepProposal({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  const kept = run.keptIds.map((id) => run.ideas.find((i) => i.id === id)!).filter(Boolean);
  const missing = kept.filter((i) => !run.proposals[i.id]);

  return (
    <Section eyebrow="Step 4 · Deliver" title="Proposal: one page per idea">
      <p className="max-w-2xl text-muted">Question, data, identification strategy, contribution, biggest threat. Edit freely; the scouts read what is saved here.</p>
      {missing.length ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-hair p-4">
          <span className="text-sm">{missing.length} kept idea(s) without a design yet.</span>
          <Button busy={busy === "draftProposals"} onClick={() => act("draftProposals")}>
            Draft proposals
          </Button>
        </div>
      ) : null}
      <div id="proposals" className="scroll-mt-20 space-y-6">
        {kept.filter((i) => run.proposals[i.id]).map((i) => (
          <ProposalCard key={i.id} ctx={ctx} idea={i} p={run.proposals[i.id]} />
        ))}
      </div>
      <Gate>
        <span>Saved edits go to the scouts. Unsaved edits do not.</span>
        <Button disabled={!kept.some((i) => run.proposals[i.id])} onClick={() => go(5)}>
          Go to Scouts
        </Button>
      </Gate>
    </Section>
  );
}
