import { runAction } from "@/lib/v2/actions.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  let body: Parameters<typeof runAction>[0];
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }
  const res = await runAction(body);
  return Response.json(res.body, { status: res.status });
}
