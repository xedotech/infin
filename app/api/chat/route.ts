import { getSession } from "@/lib/session";
import { consume, clientIp } from "@/lib/limits";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MAX_MESSAGES = 30;
const MAX_CONTENT_LENGTH = 64_000;
const MAX_TOTAL_CHARS = 200_000;

const SYS: Record<"chat" | "creator", string> = {
  chat: "You are Infin, the Ymir Labs playground assistant powered by Crouton Alpha. Be concise and accurate. When you write runnable code, put it in a fenced block tagged python, html, js or jsx so the user can run it in the Lab.",
  creator: `You are Infin Creator mode. Inspired by DeepSeek Harness Creator Mode (build plugins by chat), you build small self-contained web plugins/apps that run in a sandboxed browser preview.
Always answer with a short plan, then output EVERY file of the project as fenced blocks whose info string is the path, e.g. \`\`\`file:index.html, \`\`\`file:style.css, \`\`\`file:app.js. index.html is the entry and must link the other files by relative path. No build step, no npm; you may load libraries from https://cdn.jsdelivr.net or https://unpkg.com via <script> tags. No server code, no external API keys. When asked for changes, re-output only the files that changed, in full.`,
};

type CleanMessage = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Start a session first" }, { status: 401 });

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "Chat service not configured" }, { status: 503 });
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

  const { messages, mode } = body as { messages?: unknown; mode?: unknown };
  if (mode !== "chat" && mode !== "creator") {
    return Response.json({ error: "Invalid mode" }, { status: 400 });
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ error: "No messages" }, { status: 400 });
  }

  const sanitized: CleanMessage[] = [];
  let totalChars = 0;
  for (const item of messages.slice(-MAX_MESSAGES)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const { role, content } = item as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") continue;
    if (typeof content !== "string") continue;
    const bounded = content.slice(0, MAX_CONTENT_LENGTH);
    if (!bounded.trim()) continue;
    if (totalChars + bounded.length > MAX_TOTAL_CHARS) break;
    totalChars += bounded.length;
    sanitized.push({ role, content: bounded });
  }

  if (sanitized.length === 0) {
    return Response.json({ error: "No valid messages" }, { status: 400 });
  }

  const err = await consume(s, clientIp(req.headers));
  if (err) return Response.json({ error: err }, { status: 429 });

  try {
    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://infin.ymirlabs.tech",
        "X-Title": "Ymir Labs Infin",
      },
      body: JSON.stringify({
        model: process.env.MODEL || "stealth/crouton-alpha",
        stream: true,
        reasoning: { effort: mode === "creator" ? "medium" : "low" },
        max_tokens: mode === "creator" ? 16000 : 6000,
        messages: [{ role: "system", content: SYS[mode] }, ...sanitized],
      }),
    });

    if (!r.ok || !r.body) {
      const t = await r.text();
      return Response.json(
        {
          error: r.status === 429 ? "Model is rate-limited upstream, try again shortly." : "Model error " + r.status,
          detail: t.slice(0, 300),
        },
        { status: 502 }
      );
    }

    return new Response(r.body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  } catch {
    return Response.json({ error: "Upstream model request failed" }, { status: 502 });
  }
}
