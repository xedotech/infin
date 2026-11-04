import { cookies } from "next/headers"; import { setSession } from "@/lib/session";
export async function GET(req: Request) {
  const url = new URL(req.url); const c = await cookies();
  if (!url.searchParams.get("code") || url.searchParams.get("state") !== c.get("g_state")?.value) return new Response("Bad state", { status: 400 });
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ code: url.searchParams.get("code")!, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: url.origin + "/api/auth/google/callback", grant_type: "authorization_code" }) });
  const t = await r.json(); if (!t.id_token) return new Response("Sign-in failed", { status: 400 });
  const p = JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString());
  if (!p.email_verified) return new Response("Email not verified", { status: 400 });
  await setSession({ id: p.sub, kind: "user", email: p.email.toLowerCase(), name: p.name }); c.delete("g_state");
  return Response.redirect(url.origin + "/");
}
