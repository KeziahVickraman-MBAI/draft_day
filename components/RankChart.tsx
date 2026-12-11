"use client";
// Compact ranked list: furthest from the obvious first. Click a row to see it on the map.
import { useState } from "react";
import { sig, type Ranked } from "@/lib/charts.ts";
import type { Source } from "@/lib/types.ts";
import { Button } from "./ui";

export function RankChart({
  data,
  keptIds,
  canKeep,
  onKeep,
  locked,
  selectedId,
  onSelect,
}: {
  data: Ranked;
  keptIds: string[];
  canKeep: boolean;
  onKeep: (id: string) => void;
  locked: boolean;
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const [show, setShow] = useState<"all" | Source>("all");
  const [expanded, setExpanded] = useState(false);
  const rows = data.rows.filter((r) => show === "all" || r.source === show);
  const LIMIT = 8;
  const visible = expanded ? rows : rows.slice(0, LIMIT);
  const top = Math.max(data.max, 1);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold">Ranked</h3>
        <div className="flex gap-1 rounded-lg bg-wash p-0.5 text-xs" role="tablist">
          {(["all", "ai-draftday", "human"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={show === k}
              onClick={() => setShow(k)}
              className={`rounded-md px-2 py-1 ${show === k ? "bg-white font-semibold shadow-sm" : "text-muted"}`}
            >
              {k === "all" ? "All" : k === "human" ? "Mine" : "Draft Day"}
            </button>
          ))}
        </div>
      </div>
      <ul className="divide-y divide-hair">
        {visible.map((r) => {
          const kept = keptIds.includes(r.id);
          const sel = r.id === selectedId;
          return (
            <li key={r.id} className={`flex items-center gap-3 py-2 pl-2 ${sel ? "border-l-2 border-ink bg-wash" : "border-l-2 border-transparent"}`}>
              <button type="button" onClick={() => onSelect(r.id)} className="min-w-0 flex-1 text-left">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs font-bold">{r.code}</span>
                  <span className={`truncate text-sm ${r.source === "human" ? "mine" : ""}`}>{r.title}</span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-hair">
                  <div className={`h-1 rounded-full ${r.source === "human" ? "bg-ink" : "bg-accent"}`} style={{ width: `${Math.max(2, (Math.max(0, r.z) / top) * 100)}%` }} />
                </div>
              </button>
              <span className={`w-12 text-right font-mono text-xs font-semibold tabular-nums ${r.z >= 2 ? "text-accent" : "text-muted"}`}>{sig(r.z)}</span>
              <Button kind={kept ? "primary" : "secondary"} disabled={locked || (!kept && !canKeep)} onClick={() => onKeep(r.id)} className="min-h-8 w-16 px-2 text-xs">
                {kept ? "Kept" : "Keep"}
              </Button>
            </li>
          );
        })}
      </ul>
      {rows.length > LIMIT ? (
        <Button kind="ghost" onClick={() => setExpanded(!expanded)} className="text-xs">
          {expanded ? "Show fewer" : `Show all ${rows.length}`}
        </Button>
      ) : null}
      {rows.length === 0 ? <p className="text-sm text-muted">No ideas scored yet.</p> : null}
    </div>
  );
}
