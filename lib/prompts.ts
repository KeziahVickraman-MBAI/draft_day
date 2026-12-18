// Versioned prompt files in prompts/, chosen by prompts/active.json.
// Never edit a version that has been used; add a new file and point active.json at it.
import fs from "node:fs";
import path from "node:path";
import type { Brief } from "./types.ts";

export type PromptName = "baseline" | "cards" | "prospects" | "proposal" | "scout" | "plan" | "deck" | "idea" | "scout2" | "merge" | "sheet" | "branch" | "baseline2" | "rework";

export interface LoadedPrompt {
  version: string; // file name, e.g. prospects.v1.md
  system: string;
  user: string;
}

function promptsDir(): string {
  return process.env.PROMPTS_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "prompts");
}

/** The prompt file each step uses right now (prompts/active.json). */
export function activeVersions(): Record<string, string> {
  return JSON.parse(fs.readFileSync(path.join(promptsDir(), "active.json"), "utf8")) as Record<string, string>;
}

export function loadPrompt(name: PromptName, vars: Record<string, string | number> = {}): LoadedPrompt {
  const dir = promptsDir();
  const active = JSON.parse(fs.readFileSync(path.join(dir, "active.json"), "utf8")) as Record<string, string>;
  const version = active[name];
  if (!version) throw new Error(`no active prompt for ${name}`);
  const raw = fs.readFileSync(path.join(dir, version), "utf8");
  let system = "";
  let body = raw;
  const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (m) {
    body = raw.slice(m[0].length);
    const sys = m[1].match(/^system:\s*(.*)$/m);
    if (sys) system = sys[1].trim();
  }
  return { version, system: fill(system, vars), user: fill(body.trim(), vars) };
}

export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => (k in vars ? String(vars[k]) : ""));
}

export function briefText(b: Brief): string {
  return [
    `Sport and my role: ${b.sport || "(not given)"}`,
    `Data I can reach: ${b.data || "(not given)"}`,
    `Methods I know: ${b.methods || "(not given)"}`,
    `A question that bothers me: ${b.question || "(not given)"}`,
    `Deadline and limits: ${b.limits || "(not given)"}`,
  ].join("\n");
}
