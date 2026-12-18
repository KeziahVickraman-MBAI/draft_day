"use client";
import { useEffect, useState } from "react";
import type { DataAccess, PlayerCard, Weeks } from "@/lib/v2/types.ts";
import { Button, RoundTitle } from "./bits";
import type { Ctx2 } from "./DraftNight";

const DATA: { v: DataAccess; t: string }[] = [
  { v: "none", t: "None yet" },
  { v: "video", t: "Video" },
  { v: "public", t: "Public stats" },
  { v: "club", t: "Club access" },
];
const input = "w-full rounded-lg border border-ink/20 bg-white px-3 py-2.5 text-[16px] focus:border-accent focus:outline-none";

function Field({ id, label, hint, children }: { id: string; label: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-bold">
        {label}
      </label>
      {children}
      <p className="text-xs text-muted">{hint}</p>
    </div>
  );
}

/** The player card preview: how the form reads as a trading card. */
function PlayerPreview({ p }: { p: PlayerCard }) {
  const dataText = p.data.length ? p.data.map((d) => DATA.find((x) => x.v === d)!.t).join(" · ") : "–";
  return (
    <div className="deal relative mx-auto w-full max-w-[20rem] overflow-hidden rounded-3xl bg-ink p-5 text-white shadow-xl">
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">
        <span>Player card</span>
        <span>{p.weeks} wks</span>
      </div>
      <div className="mt-6 font-display text-3xl font-extrabold leading-none">{p.sport.split(",")[0] || "Your sport"}</div>
      <div className="mt-1 text-sm text-white/75">{p.sport.split(",").slice(1).join(",").trim() || "your role"}</div>
      <div className="mt-1 text-sm text-accent-light">{p.place || "where you play"}</div>
      <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 text-xs">
        <div>
          <dt className="text-white/50">Data</dt>
          <dd className="mt-0.5 font-semibold">{dataText}</dd>
        </div>
        <div>
          <dt className="text-white/50">Methods</dt>
          <dd className="mt-0.5 line-clamp-2 font-semibold">{p.methods || "–"}</dd>
        </div>
      </dl>
      <div className="mt-4 rounded-xl bg-white/10 p-3">
        <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">What bugs me</div>
        <p className="mine mt-1 line-clamp-4 text-[15px] leading-snug">{p.bug || "…"}</p>
      </div>
      {p.confirmedAt ? <span className="absolute right-4 top-12 rotate-6 rounded border-2 border-accent-light px-2 py-0.5 text-xs font-extrabold uppercase text-accent-light">Locked in</span> : null}
    </div>
  );
}

export function Round1Player({ ctx }: { ctx: Ctx2 }) {
  const { run, act, busy, go } = ctx;
  const locked = Boolean(run.player.confirmedAt);
  const [p, setP] = useState<PlayerCard>(run.player);
  useEffect(() => setP(run.player), [run.player]);
  const dirty = JSON.stringify({ ...p, confirmedAt: undefined }) !== JSON.stringify({ ...run.player, confirmedAt: undefined });
  const complete = p.sport.trim() && p.place.trim() && p.data.length && p.methods.trim() && p.bug.trim();

  const lockIn = async () => {
    if (dirty && !(await act("updatePlayer", { player: p }))) return;
    if (await act("confirmPlayer")) {
      // go straight to Round 2: the map is drawn there, while the waiting screen plays
      go(2);
      if (!run.deck.length && !run.branches) await act("branchSeed");
    }
  };

  return (
    <section>
      <RoundTitle round={1} title="Your player card" lede="Six quick answers about you. Every card you're dealt tonight is built from this.">
        {!locked ? (
          <Button kind="secondary" busy={busy === "loadSamplePlayer"} onClick={() => act("loadSamplePlayer")}>
            Use a sample player
          </Button>
        ) : null}
      </RoundTitle>
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 md:order-1">
          {locked ? (
            <div className="rounded-2xl border border-hair p-5">
              <p>Your card is locked in.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => go(2)}>Go to the deck</Button>
                <Button kind="secondary" busy={busy === "reopenPlayer"} onClick={() => act("reopenPlayer")}>
                  Edit my card
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="grid gap-5 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void lockIn();
              }}
            >
              <Field id="sport" label="Sport and role" hint="e.g. handball, former goalkeeper">
                <input id="sport" className={input} value={p.sport} onChange={(e) => setP({ ...p, sport: e.target.value })} />
              </Field>
              <Field id="place" label="Where you play" hint="e.g. Singapore, small federation">
                <input id="place" className={input} value={p.place} onChange={(e) => setP({ ...p, place: e.target.value })} />
              </Field>
              <fieldset className="space-y-1 sm:col-span-2">
                <legend className="text-sm font-bold">Data you can actually get</legend>
                <div className="flex flex-wrap gap-2 pt-1">
                  {DATA.map((d) => {
                    const on = p.data.includes(d.v);
                    return (
                      <button
                        key={d.v}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setP({ ...p, data: on ? p.data.filter((x) => x !== d.v) : [...p.data, d.v] })}
                        className={`min-h-11 rounded-full border-2 px-4 text-sm font-semibold ${on ? "border-ink bg-ink text-white" : "border-ink/15 hover:border-ink/40"}`}
                      >
                        {d.t}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted">Pick all that apply.</p>
              </fieldset>
              <Field id="methods" label="Methods you know" hint="e.g. DiD, synthetic control, Bayesian">
                <input id="methods" className={input} value={p.methods} onChange={(e) => setP({ ...p, methods: e.target.value })} />
              </Field>
              <fieldset className="space-y-1">
                <legend className="text-sm font-bold">Time you have</legend>
                <div className="flex gap-2 pt-1">
                  {([4, 8, 12] as Weeks[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={p.weeks === w}
                      onClick={() => setP({ ...p, weeks: w })}
                      className={`min-h-11 flex-1 rounded-lg border-2 text-sm font-semibold ${p.weeks === w ? "border-ink bg-ink text-white" : "border-ink/15 hover:border-ink/40"}`}
                    >
                      {w} weeks
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="sm:col-span-2">
                <Field id="bug" label="One thing that bugs you about the sport" hint="In your own words. This steers the deck.">
                  <textarea id="bug" rows={3} className={`${input} mine`} value={p.bug} onChange={(e) => setP({ ...p, bug: e.target.value })} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={!complete} busy={busy === "updatePlayer" || busy === "confirmPlayer" || busy === "branchSeed"}>
                  Lock in my card and deal
                </Button>
                {!complete ? <span className="ml-3 text-sm text-muted">Fill in every answer to lock in.</span> : null}
              </div>
            </form>
          )}
        </div>
        <div className="order-1 md:order-2">
          <PlayerPreview p={locked ? run.player : p} />
          {!locked && !run.deals ? (
            <p className="mt-4 text-sm text-muted">
              First time here?{" "}
              <button type="button" className="font-semibold text-accent underline disabled:opacity-50" disabled={busy === "sampleNight"} onClick={() => act("sampleNight")}>
                See a finished night
              </button>{" "}
              and the reference sheet it ends with.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
