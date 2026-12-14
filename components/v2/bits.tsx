"use client";
// Small shared pieces for the v2 screens.
import type { ReactNode } from "react";
import { LABEL_MEANING } from "@/lib/v2/labels.ts";
import type { CardType, DeckCard, IdeaCard, Label, Placement } from "@/lib/v2/types.ts";

export { Button } from "../ui";

export const CARD_NAME: Record<CardType, string> = { question: "Question", setting: "Setting", method: "Method", wildcard: "Wildcard" };
export const CARD_HINT: Record<CardType, string> = {
  question: "what you want to know",
  setting: "sport, league, level, place",
  method: "how you'd find out",
  wildcard: "a distant field to borrow from",
};

/** Label chip: grey for Crowded, deeper blue the further out. */
const LABEL_STYLE: Record<Label, string> = {
  Crowded: "bg-wash text-muted border-hair",
  Familiar: "bg-white text-ink border-ink/20",
  Fresh: "bg-accent/10 text-accent border-accent/30",
  Rare: "bg-accent/20 text-accent border-accent/50",
  Uncharted: "bg-accent text-white border-accent",
};

export function LabelChip({ label, low }: { label: Label; low?: boolean }) {
  return (
    <span title={LABEL_MEANING[label]} className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${LABEL_STYLE[label]}`}>
      {label}
      {low ? <span className="font-medium opacity-80">· rough guess</span> : null}
    </span>
  );
}

export function RoundTitle({ round, title, lede, children }: { round: number; title: string; lede: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="max-w-2xl">
        <div className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Round {round} of 5</div>
        <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">{title}</h2>
        <p className="mt-2 text-[17px] leading-relaxed text-muted">{lede}</p>
      </div>
      {children}
    </header>
  );
}

/** A deck card face. */
export function CardFace({ card, locked, delay = 0, children }: { card: DeckCard; locked?: boolean; delay?: number; children?: ReactNode }) {
  const wild = card.type === "wildcard";
  return (
    <div
      style={{ animationDelay: `${delay}ms` }}
      className={`deal relative flex min-h-[11.5rem] flex-col rounded-2xl border-2 p-4 shadow-sm ${wild ? "border-accent bg-accent text-white" : "border-ink bg-white"} ${locked ? "ring-4 ring-accent/30" : ""}`}
    >
      <div className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.16em] ${wild ? "text-white/80" : "text-muted"}`}>
        <span>{CARD_NAME[card.type]}</span>
        <Reach n={card.reach} light={wild} />
      </div>
      <div className="mt-3 font-display text-2xl font-extrabold leading-tight">{card.title}</div>
      <p className={`mt-1 text-sm leading-snug ${wild ? "text-white/90" : "text-muted"}`}>{card.text}</p>
      <div className="mt-auto pt-3">{children}</div>
      {locked ? <span className={`absolute right-3 top-9 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${wild ? "bg-white text-accent" : "bg-ink text-white"}`}>Locked</span> : null}
    </div>
  );
}

/** How far a card reaches from home: four pips. */
export function Reach({ n, light }: { n: number; light?: boolean }) {
  return (
    <span className="flex items-center gap-0.5" title={`Reach ${n} of 3: how far from the usual papers this card pushes`} aria-label={`reach ${n} of 3`}>
      {[0, 1, 2, 3].map((k) => (
        <span key={k} className={`size-1.5 rounded-full ${k <= n ? (light ? "bg-white" : "bg-accent") : light ? "bg-white/30" : "bg-hair"}`} />
      ))}
    </span>
  );
}

/** An idea card: label, title, the research question, why it's new, and the cards it came from. */
export function IdeaView({ idea, place, selected, children, delay = 0 }: { idea: IdeaCard; place?: Placement; selected?: boolean; children?: ReactNode; delay?: number }) {
  const mine = idea.source === "human";
  return (
    <article
      id={`idea-${idea.id}`}
      style={{ animationDelay: `${delay}ms` }}
      className={`flip flex scroll-mt-28 flex-col rounded-2xl border bg-white p-4 shadow-sm transition ${selected ? "border-accent ring-4 ring-accent/20" : "border-hair"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-bold ${mine ? "bg-ink text-white" : "bg-accent/10 text-accent"}`}>{idea.code}</span>
        {place ? <LabelChip label={place.label} low={place.low} /> : <span className="rounded-full border border-dashed border-ink/30 px-2.5 py-0.5 text-xs font-semibold text-muted">not on the pitch yet</span>}
        <span className="ml-auto text-xs text-muted">{mine ? "my idea" : "Draft Day"}</span>
      </div>
      <h3 className="mt-3 text-lg font-bold leading-snug">{idea.title}</h3>
      <p className={`mt-2 text-[15px] leading-relaxed ${mine ? "mine" : ""}`}>{idea.question}</p>
      {idea.whyNew ? (
        <p className="mt-3 border-l-2 border-accent pl-3 text-sm leading-snug">
          <span className="font-semibold">Why it's new: </span>
          <span className={mine ? "mine" : "text-muted"}>{idea.whyNew}</span>
        </p>
      ) : null}
      {idea.builtFromTitles.length ? (
        <div className="mt-3 flex flex-wrap gap-1" aria-label="Built from these cards">
          {idea.builtFromTitles.map((t, k) => (
            <span key={k} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${k === 3 ? "bg-accent text-white" : "bg-wash text-ink"}`}>
              {t}
            </span>
          ))}
        </div>
      ) : null}
      {children}
    </article>
  );
}
