import { getSession, userKey } from "@/lib/session"; import { getJSON, setJSON, del } from "@/lib/store";
export const dynamic = "force-dynamic";
async function me() { const s = await getSession(); return s && s.kind === "user" ? userKey(s) : null; }
export async function GET(req: Request) {
  const k = await me(); if (!k) return Response.json({ error: "Sign in to sync" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (id) return Response.json(await getJSON(`c:${k}:${id}`));
  return Response.json((await getJSON(`cl:${k}`)) || []);
}
export async function POST(req: Request) {
  const k = await me(); if (!k) return Response.json({ error: "Sign in to sync" }, { status: 401 });
  const c = await req.json(); if (!c?.id) return Response.json({ error: "bad" }, { status: 400 });
  const s = JSON.stringify(c); if (s.length > 900_000) return Response.json({ error: "Conversation too large to sync" }, { status: 413 });
  await setJSON(`c:${k}:${c.id}`, c);
  const list: any[] = ((await getJSON(`cl:${k}`)) || []).filter((x: any) => x.id !== c.id);
  list.unshift({ id: c.id, title: c.title, updated: Date.now() }); await setJSON(`cl:${k}`, list.slice(0, 200));
  return Response.json({ ok: true });
}
export async function DELETE(req: Request) {
  const k = await me(); if (!k) return Response.json({ error: "no" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id"); await del(`c:${k}:${id}`);
  await setJSON(`cl:${k}`, ((await getJSON(`cl:${k}`)) || []).filter((x: any) => x.id !== id)); return Response.json({ ok: true });
}
