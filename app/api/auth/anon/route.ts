import crypto from "crypto";
import { getSession, setSession } from "@/lib/session";
import { verifyTurnstile } from "@/lib/turnstile";
import { clientIp } from "@/lib/limits";

export async function POST(req: Request) {
  const s = await getSession();
  if (s) return Response.json({ ok: true, session: s });

  const body = await req.json().catch(() => null);
  const token =
    body && typeof body === "object" && !Array.isArray(body) && typeof (body as { token?: unknown }).token === "string"
      ? (body as { token: string }).token
      : undefined;

  if (!(await verifyTurnstile(token, clientIp(req.headers)))) {
    return Response.json({ error: "Bot check failed" }, { status: 403 });
  }

  const ns = await setSession({ id: crypto.randomUUID(), kind: "anon" });
  return Response.json({ ok: true, session: ns });
}
