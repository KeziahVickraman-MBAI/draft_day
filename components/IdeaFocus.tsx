"use client";
// The selected idea, in one sentence relative to what everyone else gets, plus its details.
import { furtherThan, sig } from "@/lib/charts.ts";
import type { Idea } from "@/lib/types.ts";
import { Button, SourceChip } from "./ui";

export function IdeaFocus({
  idea,
  z,
  baseline,
  kept,
  canKeep,
  locked,
  onKeep,
}: {
  idea: Idea;
  z: number;
  baseline: number[];
  kept: boolean;
  canKeep: boolean;
  locked: boolean;
  onKeep: () => void;
}) {
  const { k, n } = furtherThan(z, baseline);
  const mine = idea.source === "human" ? "mine" : "";
  const verdict =
    z >= 2 ? "Clearly not the obvious paper." : z >= 1 ? "Edging away from the obvious." : "Inside the obvious zone: close to what everyone suggests.";
  return (
    <div className="space-y-3 rounded-xl border border-hair p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold">{idea.code}</span>
            <SourceChip source={idea.source} lane={idea.lane} />
          </div>
          <h3 className={`mt-1 text-lg font-bold leading-snug ${mine}`}>{idea.title}</h3>
        </div>
        <div className={`shrink-0 font-mono text-2xl font-bold tabular-nums ${z >= 2 ? "text-accent" : ""}`}>{sig(z)}</div>
      </div>

      {/* position against the plain-AI ideas, as one bar */}
      <div>
        <div className="flex h-2 overflow-hidden rounded-full bg-hair">
          <div className="bg-accent" style={{ width: `${n ? (k / n) * 100 : 0}%` }} />
        </div>
        <p className="mt-1.5 text-sm">
          Further from the obvious than <strong>{k} of {n}</strong> plain-AI ideas. <span className="text-muted">{verdict}</span>
        </p>
      </div>

      {idea.question && idea.question !== idea.title ? <p className={`text-sm ${mine}`}>{idea.question}</p> : null}
      <dl className="space-y-1 text-xs text-muted">
        {idea.method ? (
          <div>
            <dt className="inline font-semibold text-ink">Method </dt>
            <dd className="inline">{idea.method}</dd>
          </div>
        ) : null}
        {idea.data ? (
          <div>
            <dt className="inline font-semibold text-ink">Data to check </dt>
            <dd className="inline">{idea.data}</dd>
          </div>
        ) : null}
        {idea.trigger ? (
          <div>
            <dt className="inline font-semibold text-ink">Triggered by </dt>
            <dd className="inline">{idea.trigger}</dd>
          </div>
        ) : null}
      </dl>
      <Button kind={kept ? "primary" : "secondary"} disabled={locked || (!kept && !canKeep)} onClick={onKeep}>
        {kept ? "Kept" : "Keep this idea"}
      </Button>
    </div>
  );
}
