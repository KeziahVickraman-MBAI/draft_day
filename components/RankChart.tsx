"use client";
// Ranked distance-from-the-mean chart: the in-app view used to decide what to keep.
// One row per prospect and per idea of mine, furthest first, on a shared σ axis.
// The shaded band is where plain-prompt AI ideas sit (within 1σ of the mean).
import { useState } from "react";
import { sig, type Ranked } from "@/lib/charts.ts";
import type { Source } from "@/lib/types.ts";
import { Button } from "./ui";

const DOT: Record<Source, string> = { "ai-draftday": "bg-accent", human: "bg-ink", "ai-plain": "bg-white border border-accent" };
const NAME: Record<Source, string> = { "ai-draftday": "Draft Day", human: "Mine", "ai-plain": "Plain AI" };

export function RankChart({
  data,
  keptIds,
  canKeep,
  onKeep,
  locked,
}: {
  data: Ranked;
  keptIds: string[];
  canKeep: boolean;
  onKeep: (id: string) => void;
  locked: boolean;
}) {
  const [show, setShow] = useState<"all" | Source>("all");
  const [expanded, setExpanded] = useState(false);
  const { min, max } = data;
  const pct = (z: number) => `${((Math.max(min, Math.min(max, z)) - min) / (max - min)) * 100}%`;
  const ticks = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const rows = data.rows.filter((r) => show === "all" || r.source === show);
  const LIMIT = 10;
  const visible = expanded ? rows : rows.slice(0, LIMIT);

  // shared track: grid lines, the "as obvious as plain AI" band, zero line
  const Track = ({ children, h = "h-5" }: { children?: React.ReactNode; h?: string }) => (
    <div className={`relative ${h}`}>
      <div className="absolute inset-y-0 bg-accent/8" style={{ left: pct(-1), width: `calc(${pct(1)} - ${pct(-1)})` }} />
      {ticks.map((t) => (
        <div key={t} className={`absolute inset-y-0 w-px ${t === 0 ? "bg-accent/40" : "bg-hair"}`} style={{ left: pct(t) }} />
      ))}
      {children}
    </div>
  );

  const summary = (src: Source) => {
    const m = data.means[src];
    return m ? (
      <span className="inline-flex items-center gap-1.5">
        <span className={`inline-block size-2.5 rounded-full ${DOT[src]}`} />
        {NAME[src]} <strong className="font-mono tabular-nums">{sig(m.mean)}</strong>
        <span className="text-muted">(n={m.n})</span>
      </span>
    ) : null;
  };

  return (
    <div className="space-y-3 rounded-xl border border-hair p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">Which ideas are furthest from the obvious paper?</h3>
        <div className="flex gap-1 rounded-lg bg-wash p-1 text-sm" role="tablist">
          {(["all", "ai-draftday", "human"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={show === k}
              onClick={() => setShow(k)}
              className={`rounded-md px-2.5 py-1 ${show === k ? "bg-white font-semibold shadow-sm" : "text-muted"}`}
            >
              {k === "all" ? "All" : k === "human" ? "Mine" : "Draft Day"}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted">
        Ranked by distance from the plain-AI mean, in standard deviations (σ). The shaded band is where ordinary AI ideas sit; anything past{" "}
        <strong className="text-ink">+2σ</strong> is clearly not the obvious paper. Keep up to four.
      </p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className="text-muted">Group means:</span>
        {summary("ai-plain")}
        {summary("ai-draftday")}
        {summary("human")}
      </p>

      {/* rows: label column + track; on phones the track drops under the title */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto]">
        {/* axis */}
        <div className="hidden sm:block" />
        <div className="relative col-span-2 h-5 text-[11px] text-muted sm:col-span-1">
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2 font-mono" style={{ left: pct(t) }}>
              {t > 0 ? `+${t}` : t < 0 ? `−${-t}` : 0}σ
            </span>
          ))}
        </div>
        <div className="hidden sm:block" />

        {/* reference row: every plain-AI idea */}
        <div className="col-span-2 py-1.5 text-sm text-muted sm:col-span-1">Plain AI, the mean ({data.baseline.length})</div>
        <div className="col-span-2 sm:col-span-1">
          <Track h="h-6">
            {data.baseline.map((z, i) => (
              <span key={i} className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent bg-white" style={{ left: pct(z) }} />
            ))}
          </Track>
        </div>
        <div className="hidden sm:block" />

        {visible.map((r) => {
          const kept = keptIds.includes(r.id);
          const left = Math.min(0, r.z);
          return (
            <div key={r.id} className={`col-span-full grid grid-cols-subgrid items-center border-t border-hair py-1.5 ${kept ? "bg-accent/5" : ""}`}>
              <div className="min-w-0 text-sm" title={r.question}>
                <span className="mr-1.5 font-mono text-xs font-bold">{r.code}</span>
                <span className={r.source === "human" ? "mine" : ""}>{r.title}</span>
              </div>
              <div className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                <Track>
                  <div
                    className={`absolute top-1/2 h-0.5 -translate-y-1/2 ${r.source === "human" ? "bg-ink/40" : "bg-accent/50"}`}
                    style={{ left: pct(left), width: `calc(${pct(Math.max(0, r.z))} - ${pct(left)})` }}
                  />
                  <span
                    className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${DOT[r.source]}`}
                    style={{ left: pct(r.z) }}
                  />
                </Track>
              </div>
              <div className="col-start-2 row-start-1 flex items-center gap-2 sm:col-start-3">
                <span className={`w-12 text-right font-mono text-xs font-semibold tabular-nums ${r.z >= 2 ? "text-accent" : ""}`}>{sig(r.z)}</span>
                <Button kind={kept ? "primary" : "secondary"} disabled={locked || (!kept && !canKeep)} onClick={() => onKeep(r.id)} className="min-h-8 w-20 px-2">
                  {kept ? "Kept" : "Keep"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {rows.length > LIMIT ? (
        <Button kind="ghost" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show top 10 only" : `Show all ${rows.length}`}
        </Button>
      ) : null}
      {rows.length === 0 ? <p className="text-sm text-muted">No ideas scored yet.</p> : null}
    </div>
  );
}
