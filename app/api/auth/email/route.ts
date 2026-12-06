import crypto from "crypto";
import { setJSON, incr } from "@/lib/store";
import { verifyTurnstile } from "@/lib/turnstile";
import { clientIp } from "@/lib/limits";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function POST(req: Request) {
  if (!process.env.RESEND_API_KEY) {
    return Response.json({ error: "Email sign-in not configured yet" }, { status: 501 });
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

  const { email, token } = body as { email?: unknown; token?: unknown };
  const e = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!e || e.length > 254 || !EMAIL_RE.test(e)) {
    return Response.json({ error: "Invalid email" }, { status: 400 });
  }

  const ip = clientIp(req.headers);
  const turnstileToken = typeof token === "string" ? token : undefined;
  if (!(await verifyTurnstile(turnstileToken, ip))) {
    return Response.json({ error: "Bot check failed" }, { status: 403 });
  }

  if ((await incr("otp-ip:" + ip, 3600)) > 5) {
    return Response.json({ error: "Too many codes requested" }, { status: 429 });
  }
  if ((await incr("otp-email:" + e, 3600)) > 3) {
    return Response.json({ error: "Too many codes sent to this email" }, { status: 429 });
  }

  const code = String(crypto.randomInt(100000, 1000000));
  await setJSON("otp:" + e, { code, tries: 0 }, 600);

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Infin <onboarding@resend.dev>",
        to: e,
        subject: "Your Infin sign-in code: " + code,
        text: `Your Ymir Labs Infin code is ${code}. It expires in 10 minutes.`,
      }),
    });
    if (!r.ok) {
      return Response.json({ error: "Could not send email" }, { status: 502 });
    }
  } catch {
    return Response.json({ error: "Could not send email" }, { status: 502 });
  }

  return Response.json({ ok: true });
}
