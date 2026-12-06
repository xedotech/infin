import { getSession, userKey } from "@/lib/session";
import { getJSON, setJSON, del } from "@/lib/store";

export const dynamic = "force-dynamic";

const CONVO_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

async function me() {
  const s = await getSession();
  return s && s.kind === "user" ? userKey(s) : null;
}

export async function GET(req: Request) {
  const k = await me();
  if (!k) return Response.json({ error: "Sign in to sync" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (id !== null) {
    if (!CONVO_ID_RE.test(id)) {
      return Response.json({ error: "Invalid conversation id" }, { status: 400 });
    }
    return Response.json(await getJSON(`c:${k}:${id}`));
  }

  return Response.json((await getJSON(`cl:${k}`)) || []);
}

export async function POST(req: Request) {
  const k = await me();
  if (!k) return Response.json({ error: "Sign in to sync" }, { status: 401 });

  let c: unknown;
  try {
    c = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!c || typeof c !== "object" || Array.isArray(c)) {
    return Response.json({ error: "Invalid conversation payload" }, { status: 400 });
  }

  const convo = c as { id?: unknown; title?: unknown };
  if (typeof convo.id !== "string" || !CONVO_ID_RE.test(convo.id)) {
    return Response.json({ error: "Invalid conversation id" }, { status: 400 });
  }

  const s = JSON.stringify(c);
  if (s.length > 900_000) {
    return Response.json({ error: "Conversation too large to sync" }, { status: 413 });
  }

  await setJSON(`c:${k}:${convo.id}`, c);
  const title = typeof convo.title === "string" ? convo.title.slice(0, 200) : "Untitled";
  const list: Array<{ id: string; title: string; updated: number }> = ((await getJSON(`cl:${k}`)) || []).filter(
    (x: { id?: string }) => x.id !== convo.id
  );
  list.unshift({ id: convo.id, title, updated: Date.now() });
  await setJSON(`cl:${k}`, list.slice(0, 200));
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const k = await me();
  if (!k) return Response.json({ error: "Sign in to sync" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id || !CONVO_ID_RE.test(id)) {
    return Response.json({ error: "Invalid conversation id" }, { status: 400 });
  }

  await del(`c:${k}:${id}`);
  await setJSON(
    `cl:${k}`,
    ((await getJSON(`cl:${k}`)) || []).filter((x: { id?: string }) => x.id !== id)
  );
  return Response.json({ ok: true });
}
