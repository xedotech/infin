import crypto from "crypto";

export const SESSION_TTL_SEC = 60 * 60 * 24 * 60; // 60 days
export const SESSION_TTL_MS = SESSION_TTL_SEC * 1000;

export type Session = {
  id: string;
  kind: "anon" | "user";
  email?: string;
  name?: string;
  exp: number;
};

export type SessionInput = Omit<Session, "exp"> & { exp?: number };

let devFallbackSecret: string | null = null;

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production") {
    if (!secret || secret.length < 32) {
      throw new Error("SESSION_SECRET must be set and at least 32 characters in production");
    }
    return secret;
  }
  if (secret && secret.length > 0) {
    return secret;
  }
  if (!devFallbackSecret) {
    devFallbackSecret = crypto.randomBytes(32).toString("hex");
  }
  return devFallbackSecret;
}

const sign = (s: string) => crypto.createHmac("sha256", getSecret()).update(s).digest("base64url");

export function encode(s: SessionInput): string {
  const payload: Session = {
    ...s,
    exp: typeof s.exp === "number" && Number.isFinite(s.exp) ? s.exp : Date.now() + SESSION_TTL_MS,
  };
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return p + "." + sign(p);
}

export function decode(v?: string): Session | null {
  if (!v || typeof v !== "string") return null;
  const parts = v.split(".");
  if (parts.length !== 2) return null;
  const [p, sig] = parts;
  if (!p || !sig) return null;

  const expected = sign(p);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    if (typeof parsed.id !== "string" || !parsed.id) return null;
    if (parsed.kind !== "anon" && parsed.kind !== "user") return null;
    if (typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp) || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed as Session;
  } catch {
    return null;
  }
}

export async function getSession() {
  const { cookies } = await import("next/headers");
  return decode((await cookies()).get("infin_s")?.value);
}

export async function setSession(s: SessionInput): Promise<Session> {
  const { cookies } = await import("next/headers");
  const session: Session = {
    ...s,
    exp: typeof s.exp === "number" && Number.isFinite(s.exp) ? s.exp : Date.now() + SESSION_TTL_MS,
  };
  (await cookies()).set("infin_s", encode(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SEC,
  });
  return session;
}

export const userKey = (s: Session) => (s.kind === "user" ? "u:" + (s.email || s.id) : "a:" + s.id);

export const authConfig = () => ({
  google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  email: !!process.env.RESEND_API_KEY,
  turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "",
});
