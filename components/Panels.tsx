"use client";
import { useState } from "react";
import { allExports } from "@/lib/exports.ts";
import type { Ctx } from "./DraftDay";
import { Button, Label, inputCls } from "./ui";

function download(name: string, content: string | Blob, type = "text/plain") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/^figures\//, "");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function svgToPngDataUrl(svg: string, scale = 3): Promise<string> {
  const m = svg.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  const w = m ? Number(m[1]) : 600;
  const h = m ? Number(m[2]) : 400;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("SVG did not load"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    const g = canvas.getContext("2d")!;
    g.scale(scale, scale);
    g.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function HowMeasured({ ctx }: { ctx: Ctx }) {
  const n = ctx.run.novelty;
  return (
    <details id="how" className="rounded-xl border border-hair p-4 sm:p-5">
      <summary className="cursor-pointer text-lg font-bold">How this is measured</summary>
      <div className="mt-3 grid gap-4 text-sm leading-relaxed md:grid-cols-2">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            <strong>Baseline.</strong> The plain prompt <q>Give me 10 sports-analytics research paper ideas.</q> runs 3 times per model lane with no
            brief. These are the <em>ai-plain</em> ideas: the mean.
          </li>
          <li>
            <strong>Embed</strong> every idea (title + one-line question). Centroid <strong>c</strong> = mean of the baseline vectors.
          </li>
          <li>
            For baseline ideas, cosine distance to <strong>c</strong>: mean <strong>μ₀</strong>, standard deviation <strong>σ₀</strong>.
          </li>
          <li>
            For any idea x: <code className="rounded bg-wash px-1">z = (dist(x, c) − μ₀) / σ₀</code>, shown as “+2.7σ”. Baseline ideas average 0σ by
            construction.
          </li>
          <li>
            <strong>Court chart:</strong> distance from the crosshair encodes z (the disc is the baseline mean distance, rings are +1σ/+2σ/+3σ beyond
            it). Direction comes from a 2-D PCA and only separates ideas; it has no unit.
          </li>
        </ol>
        <div className="space-y-2 rounded-lg bg-wash p-3">
          <div className="font-semibold">Inputs for this run</div>
          {n ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
              <dt className="text-muted">Distance</dt>
              <dd>{n.method === "embeddings" ? `embeddings, ${n.model}` : "TF-IDF cosine (fallback)"}</dd>
              <dt className="text-muted">Baseline n</dt>
              <dd>{n.n}</dd>
              <dt className="text-muted">μ₀</dt>
              <dd>{n.mu0.toFixed(4)}</dd>
              <dt className="text-muted">σ₀</dt>
              <dd>{n.sigma0.toFixed(4)}</dd>
              <dt className="text-muted">Computed</dt>
              <dd>{new Date(n.computedAt).toLocaleString()}</dd>
            </dl>
          ) : (
            <p className="text-muted">Not computed yet (needs the baseline).</p>
          )}
          {n?.method === "tfidf" ? (
            <p className="text-xs text-amber-900">
              TF-IDF only sees shared words, so ideas with no words in common with the baseline all hit the same ceiling. Start the embeddings service
              for finer distances.
            </p>
          ) : null}
        </div>
      </div>
    </details>
  );
}

function IterationLog({ ctx }: { ctx: Ctx }) {
  const { run, act, busy } = ctx;
  const [f, setF] = useState({ what: "", why: "", effect: "" });
  return (
    <details className="rounded-xl border border-hair p-4 sm:p-5">
      <summary className="cursor-pointer text-lg font-bold">Iteration log · {run.iterations.length}</summary>
      <p className="mt-2 text-sm text-muted">What I changed, why, and the effect (essay Table 3). Auto rows are recorded when you deal again, write a card, re-judge or override; fill in their effect.</p>
      <ol className="mt-3 space-y-2">
        {run.iterations.map((it, i) => (
          <li key={i} className="grid gap-2 rounded-lg border border-hair p-3 text-sm sm:grid-cols-[2rem_1fr_1fr_1fr]">
            <span className="font-mono font-bold">{i + 1}</span>
            <span>
              {it.what}
              {it.auto ? <span className="ml-1 text-xs text-muted">(auto)</span> : null}
            </span>
            <span className="text-muted">{it.why}</span>
            <input
              aria-label={`Effect of change ${i + 1}`}
              className={`${inputCls} mine py-1`}
              placeholder="effect on the ideas"
              defaultValue={it.effect}
              onBlur={(e) => e.target.value !== it.effect && act("editIteration", { index: i, effect: e.target.value })}
            />
          </li>
        ))}
      </ol>
      <form
        className="mt-3 grid gap-2 sm:grid-cols-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act("addIteration", f)) setF({ what: "", why: "", effect: "" });
        }}
      >
        {(["what", "why", "effect"] as const).map((k) => (
          <div key={k} className="space-y-1">
            <Label htmlFor={`it-${k}`}>{k === "what" ? "What I changed" : k === "why" ? "Why" : "Effect"}</Label>
            <input id={`it-${k}`} className={`${inputCls} mine`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
          </div>
        ))}
        <div>
          <Button type="submit" kind="secondary" busy={busy === "addIteration"}>
            Add row
          </Button>
        </div>
      </form>
    </details>
  );
}

function Exports({ ctx }: { ctx: Ctx }) {
  const { run } = ctx;
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const files = allExports(run);
  const names = Object.keys(files);

  const pngs = async () => {
    const out: Record<string, string> = {};
    for (const n of names.filter((x) => x.endsWith(".svg"))) out[n.replace(/\.svg$/, ".png")] = await svgToPngDataUrl(files[n]);
    return out;
  };

  return (
    <section className="rounded-xl border border-hair p-4 sm:p-5">
      <h3 className="text-lg font-bold">Exports for the essay</h3>
      <p className="mt-1 text-sm text-muted">Download one at a time, or write them all to <code>./exports/</code> in the project folder.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {names.map((n) => (
          <Button
            key={n}
            kind="secondary"
            onClick={() => download(n, files[n], n.endsWith(".svg") ? "image/svg+xml" : n.endsWith(".csv") ? "text/csv" : "text/markdown")}
          >
            {n}
          </Button>
        ))}
        {names
          .filter((n) => n.endsWith(".svg"))
          .map((n) => (
            <Button
              key={`${n}-png`}
              kind="secondary"
              onClick={async () => {
                const url = await svgToPngDataUrl(files[n]);
                const blob = await (await fetch(url)).blob();
                download(n.replace(/\.svg$/, ".png"), blob);
              }}
            >
              {n.replace(/\.svg$/, ".png")}
            </Button>
          ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          busy={saving}
          onClick={async () => {
            setSaving(true);
            setSaved(null);
            try {
              const res = await fetch("/api/export", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ runId: run.id, snapshot: run, png: await pngs() }),
              });
              const j = (await res.json()) as { dir?: string; files?: string[]; error?: string };
              setSaved(j.dir ? `Saved ${j.files?.length} files to ${j.dir}/` : j.error || "Save failed");
            } catch {
              setSaved("Save failed: server unreachable");
            } finally {
              setSaving(false);
            }
          }}
        >
          Save all to ./exports
        </Button>
        {saved ? <span className="text-sm text-muted">{saved}</span> : null}
      </div>
    </section>
  );
}

function Chatlog({ ctx }: { ctx: Ctx }) {
  const log = ctx.run.chatlog;
  return (
    <details className="rounded-xl border border-hair p-4 sm:p-5">
      <summary className="cursor-pointer text-lg font-bold">Chatlog · {log.length} entries</summary>
      <ol className="mt-3 max-h-[480px] space-y-3 overflow-y-auto text-sm">
        {log
          .map((c, i) => ({ c, i }))
          .reverse()
          .map(({ c, i }) => (
            <li key={i} className="rounded-lg border border-hair p-3">
              <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                <span className="font-mono">#{i + 1}</span>
                <span>{c.step}</span>
                <span>{c.lane}</span>
                <span>{c.settings}</span>
                <span>{c.promptVersion}</span>
                {c.mock ? <span className="font-semibold">mock</span> : null}
              </div>
              {c.note ? <p className="mt-1 text-xs text-amber-900">{c.note}</p> : null}
              <details className="mt-1">
                <summary className="cursor-pointer text-xs font-semibold">prompt and response</summary>
                <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-wash p-2 text-xs">{c.prompt}</pre>
                <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-wash p-2 text-xs">{c.response}</pre>
              </details>
            </li>
          ))}
      </ol>
    </details>
  );
}

export function Panels({ ctx }: { ctx: Ctx }) {
  return (
    <div className="space-y-4">
      <HowMeasured ctx={ctx} />
      <IterationLog ctx={ctx} />
      <Chatlog ctx={ctx} />
      <Exports ctx={ctx} />
    </div>
  );
}
