"use client";
import { useState } from "react";
import { FAMILIES, FAMILY_ORDER } from "@/config/cards.ts";
import type { CardFamily } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { Button, Gate, Label, Section, inputCls } from "./ui";

export function StepExplore({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  const [own, setOwn] = useState({ family: "move" as CardFamily, title: "", prompt: "" });
  const hand = run.cards.filter((c) => !c.custom).slice(-4);
  const customs = run.cards.filter((c) => c.custom);
  const chosen = run.cards.find((c) => c.id === run.chosenCardId);
  const dealing = busy === "dealCards";

  return (
    <Section eyebrow="Step 2 of 6 · Develop" title="Explore">
      {/* action bar */}
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted">Pick one what-if card. It pushes every idea away from the obvious.</p>
        <Button kind={hand.length ? "secondary" : "primary"} busy={dealing} onClick={() => act("dealCards")}>
          {hand.length ? "Deal again" : "Deal four cards"}
        </Button>
      </div>

      {hand.length ? (
        <div id="cards" className="grid scroll-mt-20 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[...hand, ...customs].map((c) => {
            const on = c.id === run.chosenCardId;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => act("pickCard", { cardId: c.id })}
                aria-pressed={on}
                className={`group flex flex-col gap-3 rounded-xl border p-4 text-left transition ${on ? "border-ink bg-ink text-white" : "border-hair hover:border-ink/40"}`}
              >
                <span className="flex items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold uppercase tracking-wider ${on ? "text-accent-light" : "text-accent"}`}>{FAMILIES[c.family].label}</span>
                  <span className={on ? "text-white/70" : "text-muted"}>{on ? "Picked" : c.custom ? "my card" : FAMILIES[c.family].mechanism}</span>
                </span>
                <span className="font-display text-lg font-bold leading-tight">{c.title}</span>
                <span className={`text-sm leading-relaxed ${on ? "text-white/85" : "line-clamp-4 text-ink/70"} ${c.custom ? "mine" : ""}`}>{c.prompt}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FAMILY_ORDER.map((f) => (
            <div key={f} className="flex flex-col gap-2 rounded-xl border border-dashed border-hair p-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-accent">{FAMILIES[f].label}</span>
              <span className="text-sm text-muted">{FAMILIES[f].mechanism}</span>
              <span className={`mt-4 h-3 w-3/4 rounded bg-wash ${dealing ? "animate-pulse" : ""}`} />
              <span className={`h-3 w-1/2 rounded bg-wash ${dealing ? "animate-pulse" : ""}`} />
            </div>
          ))}
        </div>
      )}

      <details className="rounded-xl border border-hair p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Write my own card</summary>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr]"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act("customCard", own)) setOwn({ family: "move", title: "", prompt: "" });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="own-family">Family</Label>
            <select id="own-family" className={inputCls} value={own.family} onChange={(e) => setOwn({ ...own, family: e.target.value as CardFamily })}>
              {FAMILY_ORDER.map((f) => (
                <option key={f} value={f}>
                  {FAMILIES[f].label} · {FAMILIES[f].mechanism}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="own-title">Title</Label>
            <input id="own-title" className={`${inputCls} mine`} value={own.title} onChange={(e) => setOwn({ ...own, title: e.target.value })} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="own-prompt">Provocation</Label>
            <textarea id="own-prompt" rows={2} className={`${inputCls} mine`} value={own.prompt} onChange={(e) => setOwn({ ...own, prompt: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <Button kind="secondary" type="submit" busy={busy === "customCard"}>
              Use my card
            </Button>
          </div>
        </form>
      </details>

      <Gate>
        {chosen ? (
          <>
            <span>
              Picked: <strong>{chosen.title}</strong>
            </span>
            <Button onClick={() => go(3)}>Go to Prospects</Button>
          </>
        ) : (
          <span>Pick one card to continue.</span>
        )}
      </Gate>
    </Section>
  );
}
