# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **Infin**, please report it privately rather than opening a public issue.

- **Contact:** Open a private security advisory on GitHub or contact the maintainer via their GitHub profile.
- **Details to include:** Steps to reproduce, affected endpoint or module, potential impact, and any suggested remediation.

We aim to acknowledge vulnerability reports within 48 hours and remediate confirmed issues promptly.

## Security Architecture & Hardening

Infin implements the following security controls:

- **Session Integrity & Expiration (`lib/session.ts`):**
  - Sessions are signed with HMAC-SHA256 and verified using constant-time `crypto.timingSafeEqual` after verifying buffer lengths.
  - Tokens carry an explicit `exp` timestamp (60-day default TTL) checked on every decode.
  - In `NODE_ENV=production`, `SESSION_SECRET` is strictly required at runtime with a minimum length of 32 characters (fail-closed); development and test runs generate a fresh per-process 256-bit random fallback secret when unset.
  - Session and OAuth state cookies use `HttpOnly`, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`.
- **Authentication Controls:**
  - **Email OTP (`/api/auth/email`, `/api/auth/verify`):** Enforces Cloudflare Turnstile verification (when configured), per-IP and per-email OTP request rate limits, per-IP verification attempt throttling, per-code failed-attempt lockout (max 5 tries), strict 6-digit numeric validation, and constant-time OTP comparison (`crypto.timingSafeEqual`).
  - **Google OAuth (`/api/auth/google`, `/api/auth/google/callback`):** Uses cryptographic CSRF `state` verified with `crypto.timingSafeEqual`, validates `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, and checks Google ID token claims (`aud`, `iss`, `exp`, `email_verified === true`, `sub`, `email`).
- **API Input Validation & Prompt Injection Defense:**
  - `/api/chat`: Requires an active session and `OPENROUTER_API_KEY`, validates `mode` is `"chat"` or `"creator"`, and sanitizes `messages` so only bounded `{ role: "user" | "assistant", content: string }` items are forwarded—preventing client-side system prompt injection.
  - `/api/convos`: Requires a signed-in `"user"` session and validates conversation IDs against `/^[A-Za-z0-9_-]{1,64}$/` on `GET`, `POST`, and `DELETE` to prevent Redis key injection.
- **Browser Sandbox & HTTP Headers (`next.config.mjs`, `app/page.tsx`):**
  - Lab and Creator previews execute inside `<iframe sandbox="allow-scripts allow-modals allow-forms allow-pointer-lock">` without `allow-same-origin`.
  - Global response headers set `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Content-Type-Options: nosniff`.
