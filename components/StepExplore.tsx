"use client";
import { useState } from "react";
import { FAMILIES, FAMILY_ORDER } from "@/config/cards.ts";
import type { CardFamily } from "@/lib/types.ts";
import type { Ctx } from "./DraftDay";
import { Button, Gate, Label, Section, inputCls } from "./ui";

export function StepExplore({ ctx }: { ctx: Ctx }) {
  const { run, act, busy, go } = ctx;
  const [own, setOwn] = useState({ family: "move" as CardFamily, title: "", prompt: "" });
  const [showOwn, setShowOwn] = useState(false);
  const hand = run.cards.filter((c) => !c.custom).slice(-4);
  const customs = run.cards.filter((c) => c.custom);
  const chosen = run.cards.find((c) => c.id === run.chosenCardId);

  return (
    <Section
      eyebrow="Step 2 · Develop"
      title="Explore: pick a what-if card"
      aside={
        <div className="flex flex-wrap gap-2">
          <Button kind={hand.length ? "secondary" : "primary"} busy={busy === "dealCards"} onClick={() => act("dealCards")}>
            {hand.length ? "Deal again" : "Deal four cards"}
          </Button>
          <Button kind="secondary" onClick={() => setShowOwn((v) => !v)}>
            Write my own
          </Button>
        </div>
      }
    >
      <p className="max-w-2xl text-muted">
        One card per family. Pick one before any idea exists. The card pushes the models away from the mean.
      </p>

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
                className={`flex flex-col gap-2 rounded-xl border p-4 text-left transition ${on ? "border-accent bg-accent/5 ring-2 ring-accent" : "border-hair hover:border-ink/40"}`}
              >
                <span className="text-xs font-semibold text-accent">
                  {FAMILIES[c.family].label} · {FAMILIES[c.family].mechanism}
                  {c.custom ? " · my card" : ""}
                </span>
                <span className="font-display text-lg font-bold leading-tight">{c.title}</span>
                <span className={`text-sm leading-relaxed text-ink/80 ${c.custom ? "mine" : ""}`}>{c.prompt}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-hair p-8 text-center text-muted">No cards dealt yet.</div>
      )}

      {showOwn ? (
        <form
          className="grid gap-3 rounded-xl border border-hair p-4 sm:grid-cols-[180px_1fr]"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act("customCard", own)) {
              setOwn({ family: "move", title: "", prompt: "" });
              setShowOwn(false);
            }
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
            <Button type="submit" busy={busy === "customCard"}>
              Use my card
            </Button>
          </div>
        </form>
      ) : null}

      <Gate>
        {chosen ? (
          <>
            <span>
              Card picked: <strong>{chosen.title}</strong>. Note in your essay which card you picked and why.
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
