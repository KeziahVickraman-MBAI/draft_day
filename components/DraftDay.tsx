"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { chartPoints, courtSvg } from "@/lib/charts.ts";
import { STEPS, maxStep as computeMax } from "@/lib/steps.ts";
import type { Run } from "@/lib/types.ts";
import { Panels } from "./Panels";
import { StepBrief } from "./StepBrief";
import { StepExplore } from "./StepExplore";
import { StepPlan } from "./StepPlan";
import { StepProposal } from "./StepProposal";
import { StepProspects } from "./StepProspects";
import { StepScouts } from "./StepScouts";
import { Button } from "./ui";

// After these actions finish, bring the new result into view so it is clear what just happened.
const SCROLL_AFTER: Record<string, string> = {
  dealCards: "cards",
  generateProspects: "results",
  computeNovelty: "results",
  draftProposals: "proposals",
  judge: "verdicts",
  makePlan: "plan",
};

// The result renders a moment after the state update; retry for up to ~1.5 s until it exists.
function scrollWhenReady(id: string, tries = 15) {
  const el = document.getElementById(id);
  if (el) {
    requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
    return;
  }
  if (tries > 0) setTimeout(() => scrollWhenReady(id, tries - 1), 100);
}

const KEY = "draftday.run.v1";

export interface Status {
  mode: "mock" | "live";
  lanes: string[];
  keys: { anthropic: boolean; hf: boolean };
  embeddings: { up: boolean; model?: string; foreign?: boolean };
  openalexMailto: boolean;
}

export interface Ctx {
  run: Run;
  act: (action: string, payload?: Record<string, unknown>) => Promise<boolean>;
  busy: string | null;
  go: (n: number) => void;
  status: Status | null;
}

export default function DraftDay() {
  const [run, setRun] = useState<Run | null>(null);
  const [view, setView] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [loaded, setLoaded] = useState(false);

  const persist = useCallback((r: Run) => {
    setRun(r);
    try {
      localStorage.setItem(KEY, JSON.stringify(r));
    } catch {
      // storage full: the server copy still holds the run
    }
  }, []);

  const post = useCallback(async (body: Record<string, unknown>) => {
    const res = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({ error: "Bad response from server" }))) as { run?: Run; error?: string };
    return { ok: res.ok, status: res.status, json };
  }, []);

  const act = useCallback(
    async (action: string, payload: Record<string, unknown> = {}) => {
      setBusy(action);
      setError(null);
      try {
        let r = await post({ action, runId: run?.id, payload });
        // server restarted: send the browser copy and retry once
        if (r.status === 404 && run) r = await post({ action, runId: run.id, snapshot: run, payload });
        if (!r.ok || !r.json.run) {
          setError(r.json.error || "Request failed");
          return false;
        }
        persist(r.json.run);
        if (action === "create") setView(1);
        const target = SCROLL_AFTER[action];
        if (target) scrollWhenReady(target);
        return true;
      } catch {
        setError("Could not reach the Draft Day server. Is `npm run dev` running?");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [post, persist, run],
  );

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
    const saved = typeof window !== "undefined" ? localStorage.getItem(KEY) : null;
    if (saved) {
      try {
        const r = JSON.parse(saved) as Run;
        setRun(r);
        setView(computeMax(r));
      } catch {
        localStorage.removeItem(KEY);
      }
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded && !run && !busy) void act("create");
  }, [loaded, run, busy, act]);

  const max = run ? computeMax(run) : 1;
  const go = useCallback((n: number) => {
    setView(n);
    if (typeof window !== "undefined") document.getElementById("journey")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const heroSvg = useMemo(() => {
    if (!run?.novelty) return courtSvg([], { bare: true });
    return courtSvg(chartPoints(run), { bare: true, mu0: run.novelty.mu0 });
  }, [run]);

  const humanCount = run?.ideas.filter((i) => i.source === "human").length ?? 11;
  const aiCount = run?.ideas.filter((i) => i.source !== "human").length ?? 0;

  const ctx: Ctx | null = run ? { run, act, busy, go, status } : null;

  return (
    <main className="min-h-screen">
      {/* Hero */}
      <header className="bg-ink text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:px-8 md:grid-cols-[1.1fr_0.9fr] md:py-14">
          <div className="flex flex-col justify-between gap-8">
            <div className="text-sm text-white/80">
              <span className="font-semibold text-white">MGMT6114</span>
              <span className="mx-2 text-white/30">|</span>Creative Idea Generation
            </div>
            <div>
              <h1 className="font-display text-6xl font-extrabold leading-[0.9] tracking-tight sm:text-7xl md:text-8xl">
                Draft
                <br />
                Day<span className="text-accent-light">.</span>
              </h1>
              <p className="mt-6 max-w-md text-lg leading-relaxed text-white/85">
                A handball player turned analyst, an AI, and a platform that scouts new sports-analytics papers{" "}
                <span className="mine">far from the obvious one.</span>
              </p>
            </div>
            <dl className="grid max-w-md grid-cols-3 gap-4 border-t border-white/15 pt-5">
              <div>
                <dt className="sr-only">ideas without AI</dt>
                <dd className="font-display text-4xl font-bold">{humanCount}</dd>
                <dd className="mt-1 text-xs text-white/65">ideas without AI</dd>
              </div>
              <div>
                <dt className="sr-only">ideas with AI</dt>
                <dd className="font-display text-4xl font-bold">{aiCount || "—"}</dd>
                <dd className="mt-1 text-xs text-white/65">ideas with AI</dd>
              </div>
              <div>
                <dt className="sr-only">niche to choose</dt>
                <dd className="font-display text-4xl font-bold">1</dd>
                <dd className="mt-1 text-xs text-white/65">niche to choose</dd>
              </div>
            </dl>
          </div>
          <div className="chart mx-auto w-full max-w-[220px] md:max-w-[340px]" aria-hidden dangerouslySetInnerHTML={{ __html: heroSvg }} />
        </div>
      </header>

      {/* Mode bar */}
      <div className="border-b border-hair bg-wash">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 text-xs text-muted sm:px-8">
          <span>
            Mode:{" "}
            <strong className="text-ink">
              {status ? (status.mode === "mock" ? "sample data (MOCK_AI)" : "live models") : "…"}
            </strong>
          </span>
          {status ? <span>Lanes: {status.lanes.join(", ")}</span> : null}
          {status ? <span>Embeddings: {status.embeddings.up ? `on (${status.embeddings.model})` : status.embeddings.foreign ? "port in use by another app, TF-IDF fallback" : "off, TF-IDF fallback"}</span> : null}
          {run ? (
            <span className="ml-auto flex items-center gap-2">
              Run <code className="text-ink">{run.id}</code>
              <Button
                kind="ghost"
                onClick={() => {
                  if (confirm("Start a new run? The current run stays in your exports only if you saved them.")) {
                    localStorage.removeItem(KEY);
                    void act("create");
                  }
                }}
              >
                New run
              </Button>
            </span>
          ) : null}
        </div>
      </div>

      {/* Stepper */}
      <nav id="journey" aria-label="Journey" className="sticky top-0 z-20 border-b border-hair bg-white/95 backdrop-blur">
        <ol className="mx-auto flex max-w-6xl items-center gap-0.5 overflow-x-auto px-3 py-1.5 sm:gap-1 sm:px-6">
          {STEPS.map((s) => {
            const locked = s.n > max;
            const active = s.n === view;
            return (
              <li key={s.n} className="shrink-0">
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => go(s.n)}
                  aria-current={active ? "step" : undefined}
                  aria-label={`Step ${s.n} of ${STEPS.length}: ${s.name}${active ? " (current)" : locked ? " (locked)" : ""}`}
                  title={s.name}
                  className={`flex min-h-10 items-center gap-2 rounded-md px-2 py-1.5 text-sm sm:px-2.5 ${active ? "bg-ink text-white" : locked ? "text-muted/60" : "text-ink hover:bg-wash"}`}
                >
                  <span className={`grid size-6 place-items-center rounded-full text-xs font-bold ${active ? "bg-white text-ink" : s.n <= max ? "bg-ink text-white" : "border border-hair"}`}>{s.n}</span>
                  {/* on phones only the current step shows its name, so all six fit at 360px */}
                  <span className={`font-medium ${active ? "" : "hidden sm:inline"}`}>{s.name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        {error ? (
          <div role="alert" className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            <span>{error}</span>
            <button type="button" className="font-semibold" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        ) : null}
        {run?.notices.length ? (
          <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            {run.notices.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
            <button type="button" className="mt-1 font-semibold underline" onClick={() => act("dismissNotices")}>
              Dismiss
            </button>
          </div>
        ) : null}

        {!ctx ? (
          <p className="text-muted">Setting up a run…</p>
        ) : (
          <>
            {view === 1 && <StepBrief ctx={ctx} />}
            {view === 2 && <StepExplore ctx={ctx} />}
            {view === 3 && <StepProspects ctx={ctx} />}
            {view === 4 && <StepProposal ctx={ctx} />}
            {view === 5 && <StepScouts ctx={ctx} />}
            {view === 6 && <StepPlan ctx={ctx} />}
            <div className="mt-14">
              <Panels ctx={ctx} />
            </div>
          </>
        )}
      </div>

      <footer className="border-t border-hair py-6 text-center text-xs text-muted">
        Draft Day · MGMT6114 Creative Idea Generation · human and AI ideas are kept apart and never relabelled
      </footer>
    </main>
  );
}
