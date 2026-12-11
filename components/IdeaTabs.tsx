"use client";
// One idea at a time: a row of pills (code, short title, a badge). Scrolls sideways on phones.
import type { ReactNode } from "react";
import type { Idea } from "@/lib/types.ts";

export function IdeaTabs({ ideas, selected, onSelect, badge }: { ideas: Idea[]; selected?: string; onSelect: (id: string) => void; badge?: (i: Idea) => ReactNode }) {
  if (ideas.length < 2) return null;
  return (
    <div role="tablist" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {ideas.map((i) => {
        const on = i.id === selected;
        return (
          <button
            key={i.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(i.id)}
            className={`flex max-w-64 shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${on ? "border-ink bg-ink text-white" : "border-hair hover:border-ink/40"}`}
          >
            <span className="font-mono text-xs font-bold">{i.code}</span>
            <span className={`truncate ${i.source === "human" ? "mine" : ""}`}>{i.title}</span>
            {badge ? <span className={`shrink-0 font-mono text-xs tabular-nums ${on ? "text-white/80" : "text-muted"}`}>{badge(i)}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
