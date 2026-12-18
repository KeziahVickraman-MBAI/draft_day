"use client";
// Round 5: the reference sheet. One page to print (PDF) or download (Markdown). This is the product.
import type { ReactNode } from "react";
import { LABEL_MEANING } from "@/lib/v2/labels.ts";
import { SCOUTS } from "@/lib/v2/scouts.ts";
import { searchedNames, sheetMarkdown, workUrl } from "@/lib/v2/sheet.ts";
import { Button, Checked, MeterBar, MethodLine, Ratings, RoundTitle } from "./bits";
import type { Ctx2 } from "./DraftNight";
import { Versions } from "./Rework";

function Part({ n, title, children }: { n?: number; title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid border-t border-hair pt-4">
      <h3 className="flex items-baseline gap-2 text-sm font-bold uppercase tracking-[0.12em] text-accent">
        <span className="font-mono text-xs text-muted">{n}</span> {title}
      </h3>
      <div className="mt-2 text-[15px] leading-relaxed">{children}</div>
    </section>
  );
}

export function Round5Sheet({ ctx }: { ctx: Ctx2 }) {
  const { run, go } = ctx;
  const sh = run.sheet;
  const idea = sh ? run.ideas.find((i) => i.id === sh.ideaId) : undefined;
  if (!sh || !idea || sh.ideaId !== run.finalPick) {
    return (
      <section>
        <RoundTitle round={5} title="Your reference sheet" lede="For your supervisor: the idea, why it's new, the closest real work, data, method, first steps, milestones and risks." />
        <div className="rounded-2xl border-2 border-dashed border-ink/25 p-6">
          <p>{run.finalPick ? "Your final pick changed. Build the sheet again from the draft." : "Choose a final pick in the draft first."}</p>
          <Button className="mt-3" onClick={() => go(4)}>
            Back to the draft
          </Button>
        </div>
      </section>
    );
  }
  const sc = run.scouting[sh.ideaId];
  const lit = sc?.lit;
  const label = run.measure?.points[idea.id]?.label;
  const topic = run.measure?.basis === "question+method" ? run.measure.topic?.points[idea.id]?.label : undefined;
  const live = sh.lane !== "mock";
  const p = run.player;
  let n = 0;
  const next = () => ++n;
  const DATA_NAME = { none: "no data yet", video: "video I can code", public: "public stats", club: "club access" } as const;
  const download = () => {
    const blob = new Blob([sheetMarkdown(run)], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `draft-day-sheet-${idea.code}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <section>
      <div className="no-print">
        <RoundTitle round={5} title="Your reference sheet" lede="One page to take to your supervisor. Print it as a PDF or download it as Markdown." />
      </div>

      <article className="print-sheet mx-auto max-w-3xl rounded-2xl border border-hair bg-white p-5 shadow-sm sm:p-8">
        <header>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-bold uppercase tracking-[0.16em] text-ink">Draft Day · Reference sheet</span>
            <span>{new Date(sh.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
            <span className="rounded-md bg-wash px-1.5 py-0.5 font-mono font-bold text-ink">{idea.code}</span>
            {label ? <Ratings measure={run.measure} id={idea.id} /> : null}
            {run.sample ? <span className="font-semibold">Sample data</span> : null}
          </div>
          <h2 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{idea.source === "human" ? idea.title : <Checked text={idea.title} />}</h2>
          <p className={`mt-3 text-lg leading-relaxed ${idea.source === "human" ? "mine" : ""}`}>{idea.source === "human" ? idea.question : <Checked text={idea.question} />}</p>
          <MethodLine idea={idea} className="mt-2" />
        </header>

        <div className="mt-6 space-y-5">
          <Part n={next()} title="Who is asking">
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
              {p.sport ? (
                <>
                  <dt className="font-bold">Sport and role</dt>
                  <dd className={run.sample ? "" : "mine"}>{p.sport}</dd>
                </>
              ) : null}
              {p.place ? (
                <>
                  <dt className="font-bold">Where I play</dt>
                  <dd className={run.sample ? "" : "mine"}>{p.place}</dd>
                </>
              ) : null}
              <dt className="font-bold">Data I can get</dt>
              <dd>{p.data.length ? p.data.map((d) => DATA_NAME[d]).join(", ") : "not given"}</dd>
              {p.methods ? (
                <>
                  <dt className="font-bold">Methods I know</dt>
                  <dd className={run.sample ? "" : "mine"}>{p.methods}</dd>
                </>
              ) : null}
              <dt className="font-bold">Time</dt>
              <dd>{p.weeks} weeks</dd>
              {p.bug ? (
                <>
                  <dt className="font-bold">What bugs me</dt>
                  <dd className={run.sample ? "" : "mine"}>{p.bug}</dd>
                </>
              ) : null}
            </dl>
          </Part>

          <Part n={next()} title="Why it's not the obvious paper">
            {idea.whyNew ? <p className={idea.source === "human" ? "mine" : ""}>{idea.source === "human" ? idea.whyNew : <Checked text={idea.whyNew} />}</p> : null}
            {label ? (
              <p className="mt-1 text-sm text-muted">
                On the pitch: {topic ? <>topic <strong className="text-ink">{topic}</strong>, question </> : null}
                <strong className="text-ink">{label}</strong>, {LABEL_MEANING[label].toLowerCase()}.
              </p>
            ) : null}
          </Part>

          <Part n={next()} title="Closest existing work">
            <p>
              <Checked text={sh.closestNote} />
            </p>
            {lit?.status === "offline" ? (
              <p className="mt-2 text-sm text-amber-900">Not checked: most of the literature APIs did not answer. This does not mean nothing close exists.</p>
            ) : lit?.works.length ? (
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
                {lit.works.map((w) => (
                  <li key={w.openalexId}>
                    <a href={workUrl(w)} target="_blank" rel="noreferrer" className="font-semibold text-accent hover:underline">
                      {w.title}
                    </a>{" "}
                    <span className="text-muted">
                      {w.authors.length ? `${w.authors[0]}${w.authors.length > 1 ? " et al." : ""}, ` : ""}
                      {w.year ?? "n.d."}
                      {w.venue ? `, ${w.venue}` : ""} · via {w.source ?? "OpenAlex"}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-sm text-muted">The literature search ({lit ? searchedNames(lit) : "all APIs"}) returned nothing for &ldquo;{lit?.query}&rdquo;.</p>
            )}
            <p className="mt-2 text-xs text-muted">Only works returned in this session by {lit ? searchedNames(lit) : "the literature APIs"} are listed, each with the API it came from{lit?.query ? ` (searched for “${lit.query}”)` : ""}.</p>
            {sh.searchTerms?.length ? (
              <div className="mt-3">
                <div className="text-sm font-bold">Searches to run next</div>
                <p className="mt-1 text-sm">
                  <Checked text={sh.searchTerms.map((t) => `“${t}”`).join(" · ")} />
                </p>
                <p className="text-xs text-muted">Search phrases suggested by {live ? "the model" : "Draft Day"}, not sources.</p>
              </div>
            ) : null}
          </Part>

          <Part n={next()} title="Data">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="text-sm font-bold">What exists</div>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                  {sh.dataExists.map((d, k) => (
                    <li key={k}>
                      <Checked text={d} />
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-sm font-bold">What you&rsquo;d collect</div>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                  {sh.dataCollect.map((d, k) => (
                    <li key={k}>
                      <Checked text={d} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="mt-2 text-xs text-muted">{live ? "Data sources named by the model are unverified: check each one exists and that you may use it." : "Check each source exists and that you may use it."}</p>
          </Part>

          <Part n={next()} title="Method and identification">
            <p>
              <Checked text={sh.method} />
            </p>
            <p className="mt-2">
              <Checked text={sh.identification} />
            </p>
            {sh.expected ? (
              <p className="mt-2">
                <strong>What I expect.</strong> <Checked text={sh.expected} />
              </p>
            ) : null}
            {sh.nullResult ? (
              <p className="mt-1">
                <strong>If there is no effect.</strong> <Checked text={sh.nullResult} />
              </p>
            ) : null}
          </Part>

          <Part n={next()} title="First three steps (next two weeks)">
            <ol className="list-decimal space-y-1 pl-5">
              {sh.steps.map((s, k) => (
                <li key={k}>
                  <Checked text={s} />
                </li>
              ))}
            </ol>
          </Part>

          {sh.milestones?.length ? (
            <Part n={next()} title={`Milestones to week ${p.weeks}`}>
              <ul className="space-y-1">
                {sh.milestones.map((m, k) => (
                  <li key={k}>
                    <Checked text={m} />
                  </li>
                ))}
              </ul>
            </Part>
          ) : null}

          <Part n={next()} title="Biggest risk, and how to test it early">
            <p>
              <strong>Risk.</strong> <Checked text={sh.risk} />
            </p>
            <p className="mt-1">
              <strong>Early test.</strong> <Checked text={sh.riskTest} />
            </p>
          </Part>

          {sh.ethics?.length ? (
            <Part n={next()} title="Ethics and permissions">
              <ul className="list-disc space-y-1 pl-5">
                {sh.ethics.map((e, k) => (
                  <li key={k}>
                    <Checked text={e} />
                  </li>
                ))}
              </ul>
            </Part>
          ) : null}

          <Part n={next()} title="Questions for my supervisor">
            <ul className="list-disc space-y-1 pl-5">
              {sh.supervisorQuestions.map((q, k) => (
                <li key={k}>
                  <Checked text={q} />
                </li>
              ))}
            </ul>
          </Part>

          {sc?.takes.length ? (
            <Part n={next()} title="What the scouts said">
              <ul className="space-y-1.5 text-sm">
                {sc.takes.map((t) => {
                  const def = SCOUTS.find((s) => s.id === t.scout)!;
                  return (
                    <li key={t.scout} className="flex flex-wrap items-baseline gap-x-2">
                      <span className="w-36 shrink-0 font-bold">{def.name}</span>
                      <MeterBar meter={t.meter} name={def.meterName} />
                      {t.unstable ? <span className="text-xs font-bold text-amber-900">unstable</span> : null}
                      <span className="min-w-0 basis-full text-muted sm:basis-auto sm:flex-1">
                        <Checked text={t.line} />
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-muted">Scouts saw {sc.saw ? "the title, question and method" : "only the title and question"}, never who wrote it, asked twice each.</p>
            </Part>
          ) : null}
          {idea.versions?.length ? (
            <Part n={next()} title={`Versions (this sheet is for v${idea.versions.length + 1})`}>
              <Versions ctx={ctx} idea={idea} />
            </Part>
          ) : null}
        </div>

        <footer className="mt-6 border-t border-hair pt-3 text-xs text-muted">
          Built from {idea.source === "human" ? "my own idea" : idea.builtFromTitles.length ? idea.builtFromTitles.join(" · ") : "Draft Day"}
          {idea.mergedFrom ? ` (combo of ${idea.mergedFrom.join(" + ")})` : ""}. Written by {live ? sh.lane : "sample data, no model"}. Draft Day v2.
        </footer>
      </article>

      <div className="no-print z-10 mx-auto mt-6 sm:sticky sm:bottom-3 flex max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-hair bg-white/95 p-3 shadow-lg backdrop-blur">
        <Button onClick={() => window.print()}>Download PDF</Button>
        <Button kind="secondary" onClick={download}>
          Download Markdown
        </Button>
        <Button kind="ghost" onClick={() => go(4)}>
          Back to the draft
        </Button>
        <span className="hidden text-xs text-muted sm:inline">PDF opens your print dialog: choose &ldquo;Save as PDF&rdquo;.</span>
      </div>
    </section>
  );
}
