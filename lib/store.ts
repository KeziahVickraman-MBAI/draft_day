// Server memory for runs. The browser keeps a copy in localStorage and sends it back
// as a snapshot, so a server restart or page reload never loses a run.
import type { Run } from "./types.ts";

const g = globalThis as unknown as { __draftDayRuns?: Map<string, Run> };
const runs: Map<string, Run> = g.__draftDayRuns ?? (g.__draftDayRuns = new Map());

export function getRun(id: string): Run | undefined {
  return runs.get(id);
}

export function saveRun(run: Run): Run {
  run.updatedAt = new Date().toISOString();
  runs.set(run.id, run);
  return run;
}

/** Use the server copy if present, else adopt the browser snapshot. */
export function resolveRun(id: string | undefined, snapshot: Run | undefined): Run | undefined {
  if (id && runs.has(id)) return structuredClone(runs.get(id)!);
  if (snapshot && snapshot.id && Array.isArray(snapshot.ideas)) {
    runs.set(snapshot.id, snapshot);
    return structuredClone(snapshot);
  }
  return undefined;
}

export function clearRuns(): void {
  runs.clear();
}
