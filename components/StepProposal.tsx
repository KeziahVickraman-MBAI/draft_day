"use client";
import { useEffect, useState } from "react";
import { sig } from "@/lib/charts.ts";
import { hasUnverified } from "@/lib/citations.ts";
import type { Idea, Proposal } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { IdeaTabs } from "./IdeaTabs";
import { Button, Flagged, Gate, Section, Sigma, SourceChip, inputCls } from "./ui";

type Field = "question" | "data" | "identification" | "contribution" | "threat";
const FIELDS: { key: Field; label: string }[] = [
  { key: "question", label: "Question" },
  { key: "data", label: "Data" },
  { key: "identification", label: "Identification" },
  { key: "contribution", label: "Contribution" },
  { key: "threat", label: "Biggest threat" },
];

function ProposalSheet({ ctx, idea, p, hidden }: { ctx: Ctx; idea: Idea; p: Proposal; hidden: boolean }) {
  const { act, busy, run } = ctx;
  const [draft, setDraft] = useState(p);
  const [editing, setEditing] = useState(false);
  useEffect(() => setDraft(p), [p]);
  const dirty = FIELDS.some((f) => draft[f.key] !== p[f.key]);

  const save = async () => {
    if (await act("editProposal", { ideaId: idea.id, fields: draft })) setEditing(false);
  };

  // one-page design: the question on top, then a 2 × 2 of the other four
  const block = (f: { key: Field; label: string }, big = false) => (
    <div key={f.key} className={`space-y-1 rounded-lg p-3 ${f.key === "threat" ? "border-l-2 border-ink bg-wash" : big ? "" : "bg-wash"}`}>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
        {f.label}
        {hasUnverified(draft[f.key]) ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900 normal-case tracking-normal">unverified citation</span> : null}
      </div>
      {editing ? (
        <textarea rows={big ? 2 : 4} className={inputCls} value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} aria-label={f.label} />
      ) : (
        <p className={big ? "text-lg font-semibold leading-snug" : "text-sm leading-relaxed"}>
          {draft[f.key] ? <Flagged text={draft[f.key]} /> : <span className="text-muted">Empty</span>}
        </p>
      )}
    </div>
  );

  return (
    <article hidden={hidden} className="space-y-4 rounded-xl border border-hair p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold">{idea.code}</span>
        <h3 className={`text-xl font-bold ${idea.source === "human" ? "mine" : ""}`}>{idea.title}</h3>
        <SourceChip source={idea.source} lane={idea.lane} />
        <Sigma z={run.novelty?.points[idea.id]?.z} />
        <div className="ml-auto flex gap-2">
          {editing ? (
            <>
              <Button kind="ghost" onClick={() => (setDraft(p), setEditing(false))}>
                Cancel
              </Button>
              <Button kind="secondary" disabled={!dirty} busy={busy === "editProposal"} onClick={save}>
                Save
              </Button>
            </>
          ) : (
            <Button kind="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
        </div>
      </header>

      {block(FIELDS[0], true)}
      <div className="grid gap-3 sm:grid-cols-2">{FIELDS.slice(1).map((f) => block(f))}</div>
      {p.editedByMe ? <p className="text-xs text-muted">Edited by me. The scouts read the saved version.</p> : null}
    </article>
  );
}

export function StepProposal({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  const kept = run.keptIds.map((id) => run.ideas.find((i) => i.id === id)!).filter(Boolean);
  const missing = kept.filter((i) => !run.proposals[i.id]);
  const ready = kept.filter((i) => run.proposals[i.id]);
  const [sel, setSel] = useState<string | undefined>();
  const selected = ready.find((i) => i.id === sel)?.id ?? ready[0]?.id;

  return (
    <Section eyebrow="Step 4 of 6 · Deliver" title="Proposal">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted">A one-page research design for each kept idea. Edit anything; the scouts read what you save.</p>
        {missing.length ? (
          <Button busy={busy === "draftProposals"} onClick={() => act("draftProposals")}>
            Draft {missing.length} proposal{missing.length > 1 ? "s" : ""}
          </Button>
        ) : null}
      </div>

      {ready.length ? (
        <div id="proposals" className="scroll-mt-20 space-y-3">
          <IdeaTabs ideas={ready} selected={selected} onSelect={setSel} badge={(i) => sig(run.novelty?.points[i.id]?.z ?? 0)} />
          {ready.map((i) => (
            <ProposalSheet key={i.id} ctx={ctx} idea={i} p={run.proposals[i.id]} hidden={i.id !== selected} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-hair p-8 text-center text-sm text-muted">
          Press <strong className="text-ink">Draft proposals</strong> to turn your {kept.length} kept idea{kept.length === 1 ? "" : "s"} into one-page designs.
        </div>
      )}

      <Gate>
        <span>
          {ready.length} of {kept.length} designed.
        </span>
        <Button kind={ready.length && !missing.length ? "primary" : "secondary"} disabled={!ready.length} onClick={() => go(5)}>
          Go to Scouts
        </Button>
      </Gate>
    </Section>
  );
}
