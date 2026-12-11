"use client";
// The pick list: one row per idea, one checkbox per row. On phones the selected row opens its detail in place.
import type { ReactNode } from "react";
import { sig, type Ranked } from "@/lib/charts.ts";

/** A real checkbox look: an empty square, or a filled square with a tick. 44px tap area. */
export function PickBox({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onChange}
      className="-m-2.5 grid size-11 shrink-0 place-items-center rounded-md disabled:cursor-not-allowed disabled:opacity-35"
    >
      <span className={`grid size-[22px] place-items-center rounded-[5px] border-2 ${checked ? "border-ink bg-ink" : "border-ink/35 bg-white"}`}>
        {checked ? (
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
            <path d="M3 8.5l3 3 7-7" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </span>
    </button>
  );
}

export type Tab = "ai-draftday" | "human";

export function PickList({
  data,
  tab,
  onTab,
  keptIds,
  canPick,
  locked,
  onPick,
  openId,
  onOpen,
  detail,
}: {
  data: Ranked;
  tab: Tab;
  onTab: (t: Tab) => void;
  keptIds: string[];
  canPick: boolean;
  locked: boolean;
  onPick: (id: string) => void;
  openId?: string;
  onOpen: (id: string) => void;
  detail: (id: string) => ReactNode;
}) {
  const rows = data.rows.filter((r) => r.source === tab);
  const unscored = tab === "human" ? data.unscored : [];
  const count = (t: Tab) => data.rows.filter((r) => r.source === t).length + (t === "human" ? data.unscored.length : 0);
  const pickedIn = (t: Tab) => keptIds.filter((id) => data.rows.some((r) => r.id === id && r.source === t)).length;

  const tabBtn = (t: Tab, label: string, sub?: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === t}
      onClick={() => onTab(t)}
      className={`min-h-11 flex-1 rounded-md px-3 py-1.5 text-left text-sm sm:flex-none ${tab === t ? "bg-white font-semibold shadow-sm" : "text-muted hover:text-ink"}`}
    >
      {label} <span className="tabular-nums text-muted">({count(t)})</span>
      {pickedIn(t) ? <span className="ml-1 text-xs font-normal text-ink">· {pickedIn(t)} picked</span> : null}
      {sub ? <span className="block text-xs font-normal text-muted">{sub}</span> : null}
    </button>
  );

  const row = (id: string, code: string, title: string, right: ReactNode, opts: { checked: boolean; disabled: boolean; pickLabel: string; low?: boolean }) => {
    const open = id === openId;
    return (
      <li key={id} id={`row-${id}`} className={`scroll-mt-20 ${open ? "bg-wash" : ""}`}>
        <div className="flex items-center gap-3 px-3 py-1">
          <PickBox checked={opts.checked} disabled={opts.disabled} onChange={() => onPick(id)} label={opts.pickLabel} />
          <button type="button" onClick={() => onOpen(id)} aria-expanded={open} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
            <span className="w-8 shrink-0 text-xs font-semibold tabular-nums text-muted">{code}</span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm leading-snug">{title}</span>
              {opts.low ? <span className="text-xs text-muted">low confidence</span> : null}
            </span>
            {right}
          </button>
        </div>
        {open ? <div className="px-3 pb-3 lg:hidden">{detail(id)}</div> : null}
      </li>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-1 rounded-lg bg-wash p-1" role="tablist" aria-label="Which ideas">
        {tabBtn("ai-draftday", "Draft Day")}
        {tabBtn("human", "Mine", "compare or send to scouts")}
      </div>
      <ul className="divide-y divide-hair rounded-lg border border-hair">
        {rows.map((r) => {
          const checked = keptIds.includes(r.id);
          return row(
            r.id,
            r.code,
            r.title,
            <span className={`w-14 shrink-0 text-right text-sm font-semibold tabular-nums ${r.z >= 2 ? "text-accent" : "text-ink"}`}>{sig(r.z)}</span>,
            {
              checked,
              disabled: locked || (!checked && !canPick),
              pickLabel: checked ? `Remove ${r.code} from the scouts` : `Send ${r.code} to the scouts`,
              low: r.low,
            },
          );
        })}
        {unscored.map((u) => {
          const checked = keptIds.includes(u.id);
          return row(u.id, u.code, u.title, <span className="w-14 shrink-0 text-right text-xs text-muted">not scored</span>, {
            checked,
            disabled: locked || !checked,
            pickLabel: checked ? `Remove ${u.code}` : `Write a question for ${u.code} first`,
          });
        })}
        {rows.length + unscored.length === 0 ? <li className="p-4 text-sm text-muted">No ideas here yet.</li> : null}
      </ul>
      {unscored.length ? (
        <p className="text-xs text-muted">
          {unscored.map((u) => u.code).join(", ")} {unscored.length === 1 ? "has" : "have"} a title but no research question yet. Open one and write a sentence to score it.
        </p>
      ) : null}
    </div>
  );
}
