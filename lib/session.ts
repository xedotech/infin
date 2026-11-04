import crypto from "crypto";
import { cookies } from "next/headers";
const SECRET = process.env.SESSION_SECRET || "dev-only-secret";
export type Session = { id: string; kind: "anon" | "user"; email?: string; name?: string };
const sign = (s: string) => crypto.createHmac("sha256", SECRET).update(s).digest("base64url");
export function encode(s: Session) { const p = Buffer.from(JSON.stringify(s)).toString("base64url"); return p + "." + sign(p); }
export function decode(v?: string): Session | null {
  if (!v) return null; const [p, sig] = v.split(".");
  if (!p || !sig || sign(p) !== sig) return null;
  try { return JSON.parse(Buffer.from(p, "base64url").toString()); } catch { return null; }
}
export async function getSession() { return decode((await cookies()).get("infin_s")?.value); }
export async function setSession(s: Session) {
  (await cookies()).set("infin_s", encode(s), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 60 });
}
export const userKey = (s: Session) => (s.kind === "user" ? "u:" + (s.email || s.id) : "a:" + s.id);
export const authConfig = () => ({
  google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  email: !!process.env.RESEND_API_KEY,
  turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "",
});
