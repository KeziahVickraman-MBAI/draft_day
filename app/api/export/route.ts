import fs from "node:fs";
import path from "node:path";
import { allExports } from "@/lib/exports.ts";
import { resolveRun } from "@/lib/store.ts";
import type { Run } from "@/lib/types.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Write every export to ./exports/<date>-<runId>/ so the essay can pick them up. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { runId?: string; snapshot?: Run; png?: Record<string, string> };
  const run = resolveRun(body.runId, body.snapshot);
  if (!run) return Response.json({ error: "Run not found." }, { status: 404 });
  const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "exports", `${run.createdAt.slice(0, 10)}-${run.id}`);
  const files = allExports(run);
  try {
    for (const [name, content] of Object.entries(files)) {
      const p = path.join(dir, name);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, content, "utf8");
    }
    // PNGs are rasterised in the browser and sent as data URLs
    for (const [name, dataUrl] of Object.entries(body.png || {})) {
      if (!/^figures\/[a-z-]+\.png$/.test(name) || !dataUrl.startsWith("data:image/png;base64,")) continue;
      fs.writeFileSync(path.join(dir, name), Buffer.from(dataUrl.split(",")[1], "base64"));
    }
  } catch {
    // e.g. a hosted deployment with a read-only disk
    return Response.json({ error: "This server cannot write files. Use Download essay pack (.zip) instead." }, { status: 500 });
  }
  return Response.json({ dir: path.relative(process.cwd(), dir), files: [...Object.keys(files), ...Object.keys(body.png || {})] });
}
