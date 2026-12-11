import { embedHealth } from "@/lib/embed.ts";
import { hasClaude, hasHF, isMock, lanes } from "@/lib/env.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Reports which lanes are on. Never returns key values.
export async function GET() {
  const embed = await embedHealth();
  return Response.json({
    mode: isMock() ? "mock" : "live",
    lanes: lanes().map((l) => l.id),
    keys: { anthropic: hasClaude(), hf: hasHF() },
    embeddings: embed,
    openalexMailto: Boolean(process.env.OPENALEX_MAILTO),
  });
}
