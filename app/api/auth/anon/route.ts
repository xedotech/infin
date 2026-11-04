import crypto from "crypto";
import { getSession, setSession } from "@/lib/session";
import { verifyTurnstile } from "@/lib/turnstile";
import { clientIp } from "@/lib/limits";
export async function POST(req: Request) {
  const s = await getSession(); if (s) return Response.json({ ok: true, session: s });
  const { token } = await req.json().catch(() => ({}));
  if (!(await verifyTurnstile(token, clientIp(req.headers)))) return Response.json({ error: "Bot check failed" }, { status: 403 });
  const ns = { id: crypto.randomUUID(), kind: "anon" as const }; await setSession(ns);
  return Response.json({ ok: true, session: ns });
}
