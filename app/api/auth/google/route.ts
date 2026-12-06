import crypto from "crypto";
import { cookies } from "next/headers";

export async function GET(req: Request) {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return new Response("Google sign-in not configured", { status: 501 });
  }
  const st = crypto.randomBytes(16).toString("hex");
  (await cookies()).set("g_state", st, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  const o = new URL(req.url).origin;
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: o + "/api/auth/google/callback",
    response_type: "code",
    scope: "openid email profile",
    state: st,
    prompt: "select_account",
  }).toString();
  return Response.redirect(u.toString());
}
