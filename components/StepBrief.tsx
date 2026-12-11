"use client";
import { useEffect, useState } from "react";
import { PRIOR_PROJECTS } from "@/config/seed.ts";
import type { Brief } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { Button, Gate, Label, Section, inputCls } from "./ui";

const QUESTIONS: { key: keyof Omit<Brief, "confirmedAt">; q: string; hint: string }[] = [
  { key: "sport", q: "1. Your sport and your role in it", hint: "e.g. handball goalkeeper-facing shooter, played in France, now Division One" },
  { key: "data", q: "2. Data you can reach", hint: "public match reports, video you can hand-code, a federation contact…" },
  { key: "methods", q: "3. Methods you know", hint: "DiD, synthetic control, survival models, R…" },
  { key: "question", q: "4. A question that bothers you", hint: "the thing you keep thinking about after a match" },
  { key: "limits", q: "5. Deadline and limits", hint: "eight weeks, solo, no budget, analytics not marketing…" },
];

export function StepBrief({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  const confirmed = Boolean(run.brief.confirmedAt);
  const [draft, setDraft] = useState<Brief>(run.brief);
  useEffect(() => setDraft(run.brief), [run.brief]);

  const dirty = QUESTIONS.some((q) => draft[q.key] !== run.brief[q.key]);
  const complete = QUESTIONS.every((q) => draft[q.key].trim());

  const save = () => (dirty ? act("updateBrief", { brief: draft }) : Promise.resolve(true));

  return (
    <Section
      eyebrow="Step 1 of 6 · Discover and define"
      title="Brief"
      aside={!confirmed ? <Button kind="secondary" busy={busy === "loadSampleBrief"} onClick={() => act("loadSampleBrief")}>Fill with sample brief</Button> : null}
    >
      <p className="max-w-2xl text-muted">Five questions. Your answers become one structured brief that every model shares. No ideas exist yet.</p>

      {confirmed ? (
        <div className="grid gap-4 rounded-xl border border-hair p-5">
          {QUESTIONS.map((q) => (
            <div key={q.key}>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">{q.q.slice(3)}</div>
              <p className="mine mt-1 leading-relaxed">{run.brief[q.key]}</p>
            </div>
          ))}
        </div>
      ) : (
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          {QUESTIONS.map((q) => (
            <div key={q.key} className="space-y-1.5">
              <Label htmlFor={`brief-${q.key}`}>{q.q}</Label>
              <textarea
                id={`brief-${q.key}`}
                rows={2}
                className={`${inputCls} mine`}
                placeholder={q.hint}
                value={draft[q.key]}
                onChange={(e) => setDraft({ ...draft, [q.key]: e.target.value })}
                onBlur={() => void save()}
              />
            </div>
          ))}
        </form>
      )}

      <details className="rounded-lg border border-hair p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Context the brief can draw on: my prior projects (not ideas)</summary>
        <ul className="mt-3 space-y-3">
          {PRIOR_PROJECTS.map((p) => (
            <li key={p.name}>
              <div className="font-semibold">
                {p.name}
                {"url" in p && p.url ? (
                  <a className="ml-2 font-normal text-accent underline" href={p.url} target="_blank" rel="noreferrer">
                    site
                  </a>
                ) : null}
              </div>
              <p className="text-muted">{p.summary}</p>
            </li>
          ))}
        </ul>
      </details>

      <Gate>
        {confirmed ? (
          <>
            <span>Brief confirmed. Every model will read exactly this.</span>
            <Button kind="secondary" onClick={() => act("reopenBrief")} busy={busy === "reopenBrief"}>
              Reopen to edit
            </Button>
            <Button onClick={() => go(2)}>Go to Explore</Button>
          </>
        ) : (
          <>
            <span>{complete ? "All five answered." : "Answer all five to continue."}</span>
            <Button
              disabled={!complete}
              busy={busy === "confirmBrief" || busy === "updateBrief"}
              onClick={async () => {
                if (await save()) if (await act("confirmBrief")) go(2);
              }}
            >
              Confirm brief
            </Button>
          </>
        )}
      </Gate>
    </Section>
  );
}
