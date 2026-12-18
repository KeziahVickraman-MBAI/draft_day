"use client";
// Draft Day v2: draft night in five rounds. Shell, round bar and the action plumbing.
import { useCallback, useEffect, useRef, useState } from "react";
import { maxRound } from "@/lib/v2/rounds.ts";
import type { RunV2 } from "@/lib/v2/types.ts";
import type { ScoutPatch } from "@/lib/v2/draft.ts";
import { nightFileName, readNightFile, toNightFile } from "@/lib/v2/nightFile.ts";
import { judgedNow } from "@/lib/v2/versions.ts";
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
  /** idea ids the scouts are watching right now (background scouting) */
  scouting: string[];
  scoutAgain: (ideaId: string) => void;
}

// actions that return at once; the scouts are then asked in the background
const QUICK_DRAFT = ["draftCard", "mergeCards", "swapDraft", "reworkCard", "retryLiterature"];
const SCOUT_LANES = 2; // at most two cards scouted at once (each is eight model calls)
const MAX_SNAPSHOT = 3_500_000; // Vercel refuses request bodies over ~4.5 MB

const chatKey = (c: { at: string; step: string; lane: string }) => `${c.at}|${c.step}|${c.lane}`;

/**
 * A whole-run response was computed from the copy sent with the request. Scouting that landed in the browser while it
 * was in flight is kept (for cards still in the team), and its chatlog and log rows are kept too.
 */
function keepScouting(server: RunV2, local: RunV2 | null): RunV2 {
  if (!local || local.id !== server.id) return server;
  const out = { ...server, scouting: { ...server.scouting }, literature: { ...server.literature } };
  for (const [id, sc] of Object.entries(local.scouting || {})) {
    const idea = out.ideas.find((i) => i.id === id);
    if (!sc.takes.length || !idea) continue;
    // scouting of an earlier version never lands on a reworked card
    if (!judgedNow(sc, idea)) continue;
    const theirs = out.scouting[id];
    // the newer scouting wins (a re-scout that landed while this request was in flight is kept)
    if (!theirs?.takes.length || sc.at > theirs.at) {
      out.scouting[id] = sc;
      if (local.literature[id]) out.literature[id] = local.literature[id];
    }
  }
  // chat entries sent slimmed (large nights) get their full text back from the browser copy
  const full = new Map(local.chatlog.map((c) => [chatKey(c), c]));
  out.chatlog = server.chatlog.map((c) => ((c as { slim?: boolean }).slim ? (full.get(chatKey(c)) ?? c) : c));
  const extraNotices = local.notices.filter((n) => n.startsWith("The scouts") && !server.notices.includes(n));
  if (extraNotices.length) out.notices = [...server.notices, ...extraNotices];
  const seen = new Set(server.chatlog.map(chatKey));
  const extraChat = local.chatlog.filter((c) => !seen.has(chatKey(c)));
  if (extraChat.length) out.chatlog = [...out.chatlog, ...extraChat].sort((a, b) => a.at.localeCompare(b.at));
  const seenLog = new Set(server.log.map((l) => `${l.at}|${l.what}`));
  const extraLog = local.log.filter((l) => !seenLog.has(`${l.at}|${l.what}`) && l.what.startsWith("Scouted "));
  if (extraLog.length) out.log = [...server.log, ...extraLog].sort((a, b) => a.at.localeCompare(b.at));
  return out;
}

/** Over Vercel's body limit, send the night without the chat prompt and response text (the browser keeps it). */
function forSending(r: RunV2): RunV2 {
  if (JSON.stringify(r).length <= MAX_SNAPSHOT) return r;
  return { ...r, chatlog: r.chatlog.map((c) => ({ ...c, system: "", prompt: "", response: "", slim: true })) as RunV2["chatlog"] };
}
const REQUEST_TIMEOUT = 310_000; // just past the route's 300 s, so a stalled request never leaves a spinner forever

/** Read a reply that may not be JSON (a platform timeout page, a body-size refusal). */
async function readReply(res: Response): Promise<{ run?: RunV2; error?: string; patch?: ScoutPatch }> {
  const text = await res.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    if (res.status === 504 || res.status === 502)
      return { error: "That took longer than the server allows, so it stopped. Your night is unchanged: try again (live models are sometimes slow)." };
    if (res.status === 413) return { error: "This night has grown too large to send. Save the night to a file, then start a new night." };
    return { error: `Bad response from the server (${res.status}). Your night is unchanged: try again.` };
  }
}

export default function DraftNight() {
  const [run, setRun] = useState<RunV2 | null>(null);
  const [view, setView] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"mock" | "live" | null>(null);
  const [loaded, setLoaded] = useState(false);

  const runRef = useRef<RunV2 | null>(null);
  const save = (r: RunV2) => {
    runRef.current = r;
    try {
      localStorage.setItem(KEY, JSON.stringify(r));
    } catch {
      // the browser copy is what survives a reload (server memory does not, on Vercel): say so
      setError("This browser could not keep a copy of the night (storage full). Use “Save night” to keep it in a file.");
    }
  };
  const persist = useCallback((r: RunV2) => {
    const merged = keepScouting(r, runRef.current);
    save(merged);
    setRun(merged);
  }, []);

  // ---- background scouting: a small queue, outside the one-action-at-a-time guard
  const [scouting, setScouting] = useState<string[]>([]);
  const [scoutError, setScoutError] = useState<string | null>(null);
  const queue = useRef<{ id: string; force: boolean }[]>([]);
  const active = useRef(new Set<string>());
  const failed = useRef(new Set<string>());
  const pump = useCallback(() => {
    while (active.current.size < SCOUT_LANES && queue.current.length) {
      const job = queue.current.shift()!;
      if (active.current.has(job.id)) continue;
      active.current.add(job.id);
      setScouting([...active.current, ...queue.current.map((q) => q.id)]);
      void (async () => {
        try {
          const snap = runRef.current;
          if (!snap || !snap.drafted.includes(job.id)) return;
          const res = await fetch("/api/v2", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "scoutCard", runId: snap.id, snapshot: forSending(snap), payload: { ideaId: job.id, force: job.force } }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
          });
          const json = await readReply(res);
          const patch = json.patch;
          if (!res.ok || !patch) {
            failed.current.add(job.id);
            setScoutError(res.status === 409 ? json.error || "That card could not be scouted." : json.error || "The scouts could not be reached. Use “Ask the scouts again”.");
            return;
          }
          if (!patch.scouting) failed.current.add(job.id);
          const cur = runRef.current;
          // a different night: drop it. A card released meanwhile still keeps its scouting and chatlog rows
          // (the model calls happened, and re-drafting it then costs nothing)
          const curIdea = cur?.ideas.find((i) => i.id === job.id);
          if (!cur || cur.id !== snap.id || !curIdea) return;
          // the card was reworked while the scouts looked at the earlier version: keep the chat rows (the calls
          // happened) but not the verdict, and ask again about the version now on the card
          const stale = Boolean(patch.scouting) && !judgedNow(patch.scouting!, curIdea);
          if (stale && !cur.scouting[job.id]?.takes.length) {
            failed.current.delete(job.id);
            queue.current.push({ id: job.id, force: false });
          }
          const next: RunV2 = {
            ...cur,
            scouting: patch.scouting && !stale ? { ...cur.scouting, [job.id]: patch.scouting } : cur.scouting,
            literature: patch.literature ? { ...cur.literature, [job.id]: patch.literature } : cur.literature,
            chatlog: [...cur.chatlog, ...patch.chat],
            log: stale ? cur.log : [...cur.log, ...patch.log],
            notices: [...cur.notices, ...patch.notices.filter((n) => !cur.notices.includes(n))],
          };
          save(next);
          setRun(next);
        } catch {
          failed.current.add(job.id);
          setScoutError("The scouts did not answer in time. Use “Ask the scouts again” on the card.");
        } finally {
          active.current.delete(job.id);
          setScouting([...active.current, ...queue.current.map((q) => q.id)]);
          pump();
        }
      })();
    }
  }, []);
  const enqueue = useCallback(
    (id: string, force = false) => {
      if (active.current.has(id) || queue.current.some((q) => q.id === id)) return;
      queue.current.push({ id, force });
      setScouting([...active.current, ...queue.current.map((q) => q.id)]);
      pump();
    },
    [pump],
  );
  const scoutAgain = useCallback(
    (id: string) => {
      failed.current.delete(id);
      setScoutError(null);
      enqueue(id, true);
    },
    [enqueue],
  );
  // every drafted card without scouting gets scouted, once (a failure waits for "Ask the scouts again")
  useEffect(() => {
    if (!run?.pitchConfirmedAt) return;
    for (const id of run.drafted) if (!run.scouting[id]?.takes.length && !failed.current.has(id)) enqueue(id);
  }, [run, enqueue]);

  const inFlight = useRef(false);
  const act = useCallback(
    async (action: string, payload: Record<string, unknown> = {}) => {
      // one request at a time: the server saves whole runs, so overlapping actions would undo each other
      if (inFlight.current) return false;
      inFlight.current = true;
      setBusy(action);
      setError(null);
      try {
        const cur = runRef.current;
        const body = { ...payload, ...(QUICK_DRAFT.includes(action) ? { scout: false } : {}) };
        const post = (snapshot?: RunV2 | null) =>
          fetch("/api/v2", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action, runId: action === "create" ? undefined : cur?.id, snapshot: action === "create" ? undefined : snapshot ?? undefined, payload: body }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
          });
        // always send the browser copy, so whichever server instance answers works on the latest night
        const res = await post(cur ? forSending(cur) : null);
        const json = await readReply(res);
        if (!res.ok || !json.run) {
          setError(json.error || "Request failed");
          return false;
        }
        persist(json.run);
        if (action === "create") {
          queue.current = [];
          failed.current.clear();
          setView(1);
        }
        if (action === "sampleNight") {
          setView(5);
          window.scrollTo({ top: 0 });
        }
        return true;
      } catch (e) {
        setError(e instanceof DOMException && e.name === "TimeoutError" ? "No answer from the server in five minutes. Your night is unchanged: try again." : "Could not reach the Draft Day server.");
        return false;
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    },
    [persist],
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
        runRef.current = r;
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

  // ---- save the night to a JSON file, and open one again later
  const fileInput = useRef<HTMLInputElement>(null);
  const saveNight = () => {
    const r = runRef.current;
    if (!r) return;
    const url = URL.createObjectURL(new Blob([toNightFile(r)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nightFileName(r);
    a.click();
    URL.revokeObjectURL(url);
  };
  const openNight = async (file: File | undefined) => {
    if (!file) return;
    const got = readNightFile(await file.text());
    if ("error" in got) {
      setError(got.error);
      return;
    }
    const cur = runRef.current;
    const started = cur && !cur.sample && (cur.player.confirmedAt || cur.ideas.some((i) => i.source !== "human"));
    if (started && cur.id !== got.run.id && !confirm("Open this night? The night in this browser is replaced (save it first if you want to keep it)."))
      return;
    queue.current = [];
    failed.current.clear();
    setScoutError(null);
    setError(null);
    save(got.run);
    setRun(got.run);
    setView(maxRound(got.run));
    window.scrollTo({ top: 0 });
  };

  const max = run ? maxRound(run) : 1;
  const go = useCallback((n: number) => {
    setView(n);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  const ctx: Ctx2 | null = run ? { run, act, busy, go, mode, scouting, scoutAgain } : null;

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
            {mode ? <span className="hidden sm:inline">{mode === "mock" ? "Sample mode (no AI keys)" : "Live models"}</span> : null}
            {run ? (
              <button
                type="button"
                className="rounded-md border border-white/20 px-2.5 py-1.5 font-semibold text-white hover:border-white"
                title="Download this night as a JSON file you can open later"
                onClick={saveNight}
              >
                Save night
              </button>
            ) : null}
            <button
              type="button"
              disabled={!!busy}
              className="rounded-md border border-white/20 px-2.5 py-1.5 font-semibold text-white hover:border-white disabled:opacity-40"
              title="Open a night saved as a JSON file"
              onClick={() => fileInput.current?.click()}
            >
              Open night
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(e) => {
                void openNight(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {run ? (
              <button
                type="button"
                className="rounded-md border border-white/20 px-2.5 py-1.5 font-semibold text-white hover:border-white"
                onClick={() => {
                  if (confirm("Start a new draft night? This one is cleared from this browser. Use “Save night” first if you want to come back to it.")) {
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
        {scoutError ? (
          <div role="alert" className="mb-6 flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <span>{scoutError}</span>
            <button type="button" className="font-semibold" onClick={() => setScoutError(null)}>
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
