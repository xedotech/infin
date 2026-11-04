import crypto from "crypto"; import { setJSON, incr } from "@/lib/store"; import { verifyTurnstile } from "@/lib/turnstile"; import { clientIp } from "@/lib/limits";
export async function POST(req: Request) {
  if (!process.env.RESEND_API_KEY) return Response.json({ error: "Email sign-in not configured yet" }, { status: 501 });
  const { email, token } = await req.json(); const ip = clientIp(req.headers);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || "")) return Response.json({ error: "Invalid email" }, { status: 400 });
  if (!(await verifyTurnstile(token, ip))) return Response.json({ error: "Bot check failed" }, { status: 403 });
  if ((await incr("otp-ip:" + ip, 3600)) > 5) return Response.json({ error: "Too many codes requested" }, { status: 429 });
  const code = String(crypto.randomInt(100000, 999999)); const e = email.toLowerCase();
  await setJSON("otp:" + e, { code, tries: 0 }, 600);
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || "Infin <onboarding@resend.dev>", to: e, subject: "Your Infin sign-in code: " + code, text: `Your Ymir Labs Infin code is ${code}. It expires in 10 minutes.` }) });
  if (!r.ok) return Response.json({ error: "Could not send email" }, { status: 502 });
  return Response.json({ ok: true });
}
