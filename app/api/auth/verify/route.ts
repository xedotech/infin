import crypto from "crypto";
import { getJSON, setJSON, del, incr } from "@/lib/store";
import { setSession } from "@/lib/session";
import { clientIp } from "@/lib/limits";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const OTP_RE = /^\d{6}$/;

export async function POST(req: Request) {
  const ip = clientIp(req.headers);
  if ((await incr("otp-verify-ip:" + ip, 900)) > 15) {
    return Response.json({ error: "Too many verification attempts" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { email, code } = body as { email?: unknown; code?: unknown };
  if (typeof email !== "string" || typeof code !== "string") {
    return Response.json({ error: "Valid email and 6-digit code are required" }, { status: 400 });
  }

  const e = email.trim().toLowerCase();
  if (!e || e.length > 254 || !EMAIL_RE.test(e)) {
    return Response.json({ error: "Invalid email" }, { status: 400 });
  }

  const normalizedCode = code.trim();
  if (!OTP_RE.test(normalizedCode)) {
    return Response.json({ error: "Invalid verification code" }, { status: 400 });
  }

  const o = await getJSON<{ code: string; tries: number }>("otp:" + e);
  if (!o || typeof o.code !== "string") {
    return Response.json({ error: "Code expired" }, { status: 400 });
  }

  const storedBuf = Buffer.from(o.code, "utf8");
  const inputBuf = Buffer.from(normalizedCode, "utf8");
  const isMatch = storedBuf.length === inputBuf.length && crypto.timingSafeEqual(storedBuf, inputBuf);
  if (!isMatch) {
    o.tries = (typeof o.tries === "number" ? o.tries : 0) + 1;
    if (o.tries >= 5) await del("otp:" + e);
    else await setJSON("otp:" + e, o, 600);
    return Response.json({ error: "Wrong code" }, { status: 400 });
  }

  await del("otp:" + e);
  await setSession({ id: e, kind: "user", email: e });
  return Response.json({ ok: true });
}
