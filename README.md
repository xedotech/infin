# Infin by Ymir Labs

Infin is a Next.js AI playground powered by OpenRouter (defaulting to `stealth/crouton-alpha`) featuring a side-by-side chat interface, an in-browser execution **Lab**, and **Creator Mode** for generating and previewing multi-file web mini-apps.

## Features

- **Chat Workspace (`chat` mode):**
  - Streaming Server-Sent Events (SSE) responses from OpenRouter with reasoning display and runnable code block detection (`python`, `html`, `js`, `jsx`).
  - One-click **Run in Lab** and **Copy** controls on generated code blocks.
- **Browser Lab:**
  - **Python:** Runs Python directly in the browser via Pyodide (`v0.27.2`) inside a sandboxed `<iframe>`.
  - **Web:** Live preview for HTML, JavaScript, and React/JSX (`@babel/standalone`) inside a sandboxed `<iframe>`.
- **Creator Mode (`creator` mode):**
  - Generates self-contained multi-file web apps using fenced `file:<path>` blocks (`index.html`, CSS, JS).
  - Automatically bundles local relative CSS/JS references into a live preview, lets you edit files inline, and exports the project as a `.zip` archive via `JSZip`.
- **Authentication & Sync:**
  - **Anonymous Trial Sessions (`/api/auth/anon`):** Quick start for trial usage, optionally gated by Cloudflare Turnstile.
  - **Email OTP (`/api/auth/email`, `/api/auth/verify`):** 6-digit one-time passcodes delivered via Resend with per-IP and per-email rate limiting.
  - **Google OAuth 2.0 (`/api/auth/google`, `/api/auth/google/callback`):** OpenID Connect sign-in with CSRF state validation and ID token claim checks.
  - **Conversation Sync (`/api/convos`):** Signed-in `"user"` sessions sync conversations to Redis (Upstash / Vercel KV) or fall back to an in-memory store in local development.
- **Quotas & Rate Limiting (`/api/quota`, `lib/limits.ts`):**
  - Enforces configurable per-user/anon daily quotas (`USER_DAILY_CAP`, `ANON_DAILY_CAP`), per-IP daily caps (`IP_DAILY_CAP`), global daily/minute caps (`GLOBAL_DAILY_CAP`, `GLOBAL_MINUTE_CAP`), and per-user per-minute throttling.

## Project Structure

- `app/page.tsx` — Client UI for chat, conversation sidebar, Browser Lab, Creator editor/bundler, and sign-in modal.
- `app/api/chat/route.ts` — Authenticated streaming proxy to OpenRouter with input sanitization and quota consumption.
- `app/api/convos/route.ts` — Authenticated conversation sync API (`GET`, `POST`, `DELETE`) with strict ID validation.
- `app/api/quota/route.ts` — Returns current session, auth provider configuration, storage backend, and quota counters.
- `app/api/auth/*` — Anonymous trial, Email OTP, Google OAuth, and logout endpoints.
- `lib/session.ts` — HMAC-SHA256 signed session tokens with expiration and `timingSafeEqual` verification.
- `lib/limits.ts` — Sliding/window rate-limiting and daily quota enforcement.
- `lib/store.ts` — Upstash Redis wrapper with automatic in-memory fallback.
- `lib/turnstile.ts` — Cloudflare Turnstile verification helper.

## Environment Setup

Copy `.env.example` to `.env.local` and configure your keys:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| --- | --- | --- |
| `SESSION_SECRET` | Prod only | Random secret (>= 32 chars) for HMAC-SHA256 session cookies. Dev/test auto-generates a random per-process secret if unset. |
| `OPENROUTER_API_KEY` | Yes (chat) | OpenRouter API key used by `/api/chat`. |
| `MODEL` | No | OpenRouter model ID (default: `stealth/crouton-alpha`). |
| `RESEND_API_KEY` | No | Enables Email OTP sign-in via Resend. |
| `EMAIL_FROM` | No | Sender address for OTP emails (default: `Infin <onboarding@resend.dev>`). |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret. |
| `KV_REST_API_URL` | No | Upstash / Vercel KV REST URL (or `UPSTASH_REDIS_REST_URL`). |
| `KV_REST_API_TOKEN` | No | Upstash / Vercel KV REST token (or `UPSTASH_REDIS_REST_TOKEN`). |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | No | Cloudflare Turnstile public site key for the UI widget. |
| `TURNSTILE_SECRET_KEY` | No | Cloudflare Turnstile secret key for server verification. |

## Development, Typechecking, Testing & Build

Install dependencies:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

Run TypeScript typechecking:

```bash
npm run typecheck
```

Run unit tests:

```bash
npm test
```

Create a production build:

```bash
npm run build
```
