import crypto from "crypto";
import { cookies } from "next/headers";
import { setSession } from "@/lib/session";

export async function GET(req: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return new Response("Google sign-in not configured", { status: 501 });
  }

  const url = new URL(req.url);
  const c = await cookies();
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const savedState = c.get("g_state")?.value;

  if (!code || !state || !savedState) {
    return new Response("Bad state", { status: 400 });
  }

  const stateBuf = Buffer.from(state, "utf8");
  const savedBuf = Buffer.from(savedState, "utf8");
  if (stateBuf.length !== savedBuf.length || !crypto.timingSafeEqual(stateBuf, savedBuf)) {
    return new Response("Bad state", { status: 400 });
  }

  let tokenData: { id_token?: unknown };
  try {
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: url.origin + "/api/auth/google/callback",
        grant_type: "authorization_code",
      }),
    });
    if (!r.ok) {
      return new Response("Sign-in failed", { status: 400 });
    }
    tokenData = await r.json();
  } catch {
    return new Response("Sign-in failed", { status: 502 });
  }

  if (typeof tokenData?.id_token !== "string") {
    return new Response("Sign-in failed", { status: 400 });
  }

  const jwtParts = tokenData.id_token.split(".");
  if (jwtParts.length !== 3 || !jwtParts[1]) {
    return new Response("Sign-in failed", { status: 400 });
  }

  let p: Record<string, unknown>;
  try {
    p = JSON.parse(Buffer.from(jwtParts[1], "base64url").toString("utf8"));
  } catch {
    return new Response("Sign-in failed", { status: 400 });
  }

  if (!p || typeof p !== "object" || Array.isArray(p)) {
    return new Response("Sign-in failed", { status: 400 });
  }
  if (p.aud !== clientId) {
    return new Response("Invalid token audience", { status: 400 });
  }
  if (p.iss !== "https://accounts.google.com" && p.iss !== "accounts.google.com") {
    return new Response("Invalid token issuer", { status: 400 });
  }
  if (typeof p.exp !== "number" || !Number.isFinite(p.exp) || p.exp * 1000 <= Date.now()) {
    return new Response("Expired token", { status: 400 });
  }
  if (p.email_verified !== true) {
    return new Response("Email not verified", { status: 400 });
  }
  if (typeof p.sub !== "string" || !p.sub || typeof p.email !== "string" || !p.email) {
    return new Response("Invalid token claims", { status: 400 });
  }

  await setSession({
    id: p.sub,
    kind: "user",
    email: p.email.toLowerCase(),
    name: typeof p.name === "string" ? p.name : undefined,
  });
  c.delete("g_state");
  return Response.redirect(url.origin + "/");
}
