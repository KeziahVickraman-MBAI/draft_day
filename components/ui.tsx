"use client";
import type { ReactNode } from "react";
import { flagUnverified } from "@/lib/citations.ts";
import type { Source } from "@/lib/types.ts";

export function Button({
  children,
  onClick,
  kind = "primary",
  disabled,
  busy,
  type = "button",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: "primary" | "secondary" | "ghost";
  disabled?: boolean;
  busy?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  const base = "inline-flex items-center justify-center gap-2 rounded-md px-4 min-h-10 text-sm font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed";
  const style =
    kind === "primary"
      ? "bg-ink text-white hover:bg-black"
      : kind === "secondary"
        ? "border border-ink/20 bg-white text-ink hover:border-ink"
        : "text-accent hover:underline px-2";
  return (
    <button type={type} onClick={onClick} disabled={disabled || busy} className={`${base} ${style} ${className}`}>
      {busy ? <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-current border-r-transparent" /> : null}
      {children}
    </button>
  );
}

const SOURCE_LABEL: Record<Source, string> = { human: "me, no AI", "ai-plain": "plain AI", "ai-draftday": "Draft Day" };

export function SourceChip({ source, lane }: { source: Source; lane?: string }) {
  const style =
    source === "human"
      ? "border-ink/30 text-ink"
      : source === "ai-plain"
        ? "border-accent-light text-accent bg-white"
        : "border-accent bg-accent text-white";
  return (
    <span title={lane ? `lane: ${lane}` : undefined} className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${style}`}>
      {SOURCE_LABEL[source]}
    </span>
  );
}

export function Sigma({ z }: { z?: number }) {
  if (z === undefined || !Number.isFinite(z)) return <span className="text-xs text-muted">σ pending</span>;
  const strong = z >= 2;
  const txt = Math.abs(z) < 0.05 ? "0.0σ" : `${z >= 0 ? "+" : "−"}${Math.abs(z).toFixed(1)}σ`;
  return (
    <span
      title="Novelty index: distance from the plain-prompt mean, in baseline standard deviations"
      className={`inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${strong ? "bg-accent/10 text-accent" : z < 1 ? "bg-wash text-muted" : "bg-wash text-ink"}`}
    >
      {txt}
    </span>
  );
}

/** Model-written text: anything that looks like a citation is marked "unverified". */
export function Flagged({ text }: { text: string }) {
  const segs = flagUnverified(text || "");
  return (
    <>
      {segs.map((s, i) =>
        s.unverified ? (
          <span key={i} className="rounded bg-amber-50 px-1 text-amber-900 ring-1 ring-amber-300" title="Not returned by OpenAlex: unverified">
            {s.text} <span className="text-[10px] font-semibold uppercase tracking-wide">unverified</span>
          </span>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

export function Section({ eyebrow, title, children, aside }: { eyebrow?: string; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {eyebrow ? <div className="text-xs font-semibold uppercase tracking-wider text-accent">{eyebrow}</div> : null}
          <h2 className="text-2xl font-bold sm:text-3xl">{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Gate({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-accent/30 bg-blue-50 p-2.5 text-sm shadow-md sm:p-3">
      <span className="hidden rounded bg-accent px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white sm:inline">Your call</span>
      {children}
    </div>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div className={`rounded-lg border p-3 text-sm ${tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-hair bg-wash text-ink"}`}>{children}</div>
  );
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-semibold">
      {children}
    </label>
  );
}

export const inputCls = "w-full rounded-md border border-ink/20 bg-white px-3 py-2 text-[15px] leading-relaxed focus:border-accent focus:outline-none";
