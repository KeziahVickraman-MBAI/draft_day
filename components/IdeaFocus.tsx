"use client";
// The selected idea: code, source, σ and its one-line question first; method and data behind "More".
// My ideas without a research question are "not scored" and ask me to write one.
import { useEffect, useId, useState } from "react";
import { furtherThan, sig } from "@/lib/charts.ts";
import { LOW_CONFIDENCE_WORDS, needsQuestion, wordCount } from "@/lib/novelty.ts";
import type { Idea } from "@/lib/types.ts";
import { PickBox } from "./PickList";
import { Button, SourceChip, inputCls } from "./ui";

export function IdeaFocus({
  idea,
  z,
  baseline,
  kept,
  canPick,
  locked,
  onPick,
  onSaveQuestion,
  saving,
}: {
  idea: Idea;
  z?: number;
  baseline: number[];
  kept: boolean;
  canPick: boolean;
  locked: boolean;
  onPick: () => void;
  onSaveQuestion: (q: string) => Promise<boolean>;
  saving: boolean;
}) {
  const fid = useId();
  const unscored = needsQuestion(idea);
  const [editing, setEditing] = useState(unscored);
  const [q, setQ] = useState(unscored ? "" : idea.question);
  useEffect(() => {
    const u = needsQuestion(idea);
    setEditing(u);
    setQ(u ? "" : idea.question);
    // reset only when a different idea is shown or its question changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea.id, idea.question]);

  const scored = !unscored && z !== undefined && Number.isFinite(z);
  const words = wordCount(idea);
  const low = scored && words < LOW_CONFIDENCE_WORDS;
  const { k, n } = scored ? furtherThan(z!, baseline) : { k: 0, n: baseline.length };
  const more = [
    ["Method", idea.method],
    ["Data to check", idea.data],
    ["Grows from", idea.growsFrom],
    ["Triggered by", idea.trigger],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <div className="space-y-3 rounded-xl border border-hair bg-white p-4">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold tabular-nums">{idea.code}</span>
        <SourceChip source={idea.source} lane={idea.lane} />
        <span className={`ml-auto text-xl font-semibold tabular-nums ${scored && z! >= 2 ? "text-accent" : scored ? "" : "text-base font-normal text-muted"}`}>
          {scored ? sig(z!) : "not scored"}
        </span>
      </div>
      <h3 className="text-base font-semibold leading-snug">{idea.title}</h3>

      {editing ? (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onSaveQuestion(q)) setEditing(false);
          }}
        >
          <label htmlFor={fid} className="block text-sm">
            {unscored ? (
              <>
                <strong>Write a one-sentence research question.</strong> Every idea is scored on its title plus its question, so a title alone
                cannot be compared fairly.
              </>
            ) : (
              <strong>Edit my research question</strong>
            )}
          </label>
          <textarea id={fid} rows={2} className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Did … change … in …?" disabled={locked} />
          <div className="flex gap-2">
            <Button kind="secondary" type="submit" busy={saving} disabled={locked || !q.trim()}>
              Save and score
            </Button>
            {!unscored ? (
              <Button kind="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      ) : (
        <p className="text-sm leading-relaxed">{idea.question}</p>
      )}

      {scored ? (
        <p className="text-sm text-muted">
          Further from the obvious than <strong className="text-ink">{k} of {n}</strong> plain-prompt ideas.
          {low ? (
            <span className="mt-1 block text-ink">
              Low confidence: scored on {words} words (under {LOW_CONFIDENCE_WORDS}). Short texts look far from everything.
            </span>
          ) : null}
        </p>
      ) : null}

      <div className="flex items-center gap-3 border-t border-hair pt-3">
        <PickBox
          checked={kept}
          disabled={locked || (!kept && (!canPick || unscored))}
          onChange={onPick}
          label={kept ? `Remove ${idea.code} from the scouts` : `Send ${idea.code} to the scouts`}
        />
        <span className="text-sm">{kept ? "Picked for the scouts" : unscored ? "Score it first, then pick it" : "Pick for the scouts"}</span>
      </div>

      {more.length || (idea.source === "human" && !unscored && !editing) ? (
        <details className="text-sm">
          <summary className="cursor-pointer py-1 font-semibold">More</summary>
          <dl className="mt-2 space-y-2">
            {more.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs font-semibold text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {idea.source === "human" && !unscored && !editing && !locked ? (
            <Button kind="ghost" className="mt-1 px-0" onClick={() => setEditing(true)}>
              Edit my question
            </Button>
          ) : null}
        </details>
      ) : null}
    </div>
  );
}
