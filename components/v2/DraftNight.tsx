"use client";
// Draft Day v2: draft night in five rounds. Shell, round bar and the action plumbing.
import { useCallback, useEffect, useRef, useState } from "react";
import { maxRound } from "@/lib/v2/rounds.ts";
import type { RunV2 } from "@/lib/v2/types.ts";
import { Calibrating, LONG_ACTIONS } from "./bits";
import { Round1Player } from "./Round1Player";
import { Round2Deck } from "./Round2Deck";
import { Round3Pitch } from "./Round3Pitch";
import { Round4Draft } from "./Round4Draft";
import { Round5Sheet } from "./Round5Sheet";

const KEY = "draftday.run.v2";
export const ROUNDS = ["Player card", "The deck", "The pitch", "The draft", "Reference sheet"] as const;

export interface Ctx2 {
  run: RunV2;
  act: (action: string, payload?: Record<string, unknown>) => Promise<boolean>;
  busy: string | null;
  go: (n: number) => void;
  mode: "mock" | "live" | null;
}

export default function DraftNight() {
  const [run, setRun] = useState<RunV2 | null>(null);
  const [view, setView] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"mock" | "live" | null>(null);
  const [loaded, setLoaded] = useState(false);

  const persist = useCallback((r: RunV2) => {
    setRun(r);
    try {
      localStorage.setItem(KEY, JSON.stringify(r));
    } catch {
      // storage full: the server copy still holds the run
    }
  }, []);

  const inFlight = useRef(false);
  const act = useCallback(
    async (action: string, payload: Record<string, unknown> = {}) => {
      // one request at a time: the server saves whole runs, so overlapping actions would undo each other
      if (inFlight.current) return false;
      inFlight.current = true;
      setBusy(action);
      setError(null);
      try {
        const post = (snapshot?: RunV2) =>
          fetch("/api/v2", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, runId: run?.id, snapshot, payload }) });
        let res = await post();
        if (res.status === 404 && run) res = await post(run); // server restarted: send the browser copy
        const json = (await res.json().catch(() => ({ error: "Bad response from server" }))) as { run?: RunV2; error?: string };
        if (!res.ok || !json.run) {
          setError(json.error || "Request failed");
          return false;
        }
        persist(json.run);
        if (action === "create") setView(1);
        if (action === "sampleNight") {
          setView(5);
          window.scrollTo({ top: 0 });
        }
        return true;
      } catch {
        setError("Could not reach the Draft Day server.");
        return false;
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    },
    [persist, run],
  );

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((s: { mode: "mock" | "live" }) => setMode(s.mode))
      .catch(() => setMode(null));
    try {
      const saved = localStorage.getItem(KEY);
      const r = saved ? (JSON.parse(saved) as RunV2) : null;
      if (r?.version === 2) {
        setRun(r);
        setView(maxRound(r));
      }
    } catch {
      localStorage.removeItem(KEY);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded && !run && !busy) void act("create");
  }, [loaded, run, busy, act]);

  const max = run ? maxRound(run) : 1;
  const go = useCallback((n: number) => {
    setView(n);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  const ctx: Ctx2 | null = run ? { run, act, busy, go, mode } : null;

  return (
    <main className="min-h-screen bg-white">
      <header className="no-print bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
              Draft Day<span className="text-accent-light">.</span>
            </h1>
            <span className="hidden text-sm text-white/60 sm:inline">Find the sports-analytics paper nobody has written.</span>
          </div>
          <div className="flex items-center gap-3 text-xs text-white/60">
            {mode ? <span>{mode === "mock" ? "Sample mode (no AI keys)" : "Live models"}</span> : null}
            {run ? (
              <button
                type="button"
                className="rounded-md border border-white/20 px-2.5 py-1.5 font-semibold text-white hover:border-white"
                onClick={() => {
                  if (confirm("Start a new draft night? This one is cleared from this browser.")) {
                    localStorage.removeItem(KEY);
                    void act("create");
                  }
                }}
              >
                New night
              </button>
            ) : null}
          </div>
        </div>
        {/* round bar */}
        <nav aria-label="Rounds" className="mx-auto max-w-6xl px-2 pb-3 sm:px-6">
          <ol className="grid grid-cols-5 gap-1">
            {ROUNDS.map((name, k) => {
              const n = k + 1;
              const active = n === view;
              const open = n <= max || n === view;
              return (
                <li key={name}>
                  <button
                    type="button"
                    disabled={!open}
                    onClick={() => go(n)}
                    aria-current={active ? "step" : undefined}
                    aria-label={`Round ${n} of 5: ${name}${active ? " (current)" : !open ? " (locked)" : ""}`}
                    className={`flex min-h-11 w-full flex-col items-start justify-center rounded-lg px-2 py-1.5 text-left transition ${active ? "bg-white text-ink" : open ? "text-white hover:bg-white/10" : "text-white/35"}`}
                  >
                    <span className={`h-1 w-full rounded-full ${n < view && open ? "bg-accent-light" : active ? "bg-accent" : "bg-white/15"}`} />
                    <span className="mt-1.5 text-[11px] font-bold uppercase tracking-wider opacity-70">R{n}</span>
                    <span className={`text-xs font-semibold leading-tight sm:text-sm ${active ? "" : "hidden sm:block"}`}>{name}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
        {error ? (
          <div role="alert" className="mb-6 flex items-start justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            <span>{error}</span>
            <button type="button" className="font-semibold" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        ) : null}
        {run?.notices.length ? (
          <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            {run.notices.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
            <button type="button" className="mt-1 font-semibold underline" onClick={() => act("dismissNotices")}>
              Dismiss
            </button>
          </div>
        ) : null}
        {run?.sample ? (
          <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/15 bg-wash p-3 text-sm">
            <span>
              <strong>A finished example night</strong>, played on sample data. Click back through the rounds to see how it got here.
            </span>
            <button
              type="button"
              className="font-semibold text-accent underline"
              onClick={() => {
                localStorage.removeItem(KEY);
                void act("create");
              }}
            >
              Start my own night
            </button>
          </div>
        ) : null}
        {!ctx ? (
          <p className="text-muted">Setting up the night…</p>
        ) : view === 1 ? (
          <Round1Player ctx={ctx} />
        ) : view === 2 ? (
          <Round2Deck ctx={ctx} />
        ) : view === 3 ? (
          <Round3Pitch ctx={ctx} />
        ) : view === 4 ? (
          <Round4Draft ctx={ctx} />
        ) : (
          <Round5Sheet ctx={ctx} />
        )}
      </div>
      {busy && LONG_ACTIONS.includes(busy) ? <Calibrating action={busy} /> : null}
      <footer className="no-print border-t border-hair py-6 text-center text-xs text-muted">
        Draft Day v2 · AI deals and challenges, you pick · <a className="underline" href="/v1">v1 (11 Dec)</a>
      </footer>
    </main>
  );
}
