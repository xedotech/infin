import { getJSON, setJSON, del } from "@/lib/store"; import { setSession } from "@/lib/session";
export async function POST(req: Request) {
  const { email, code } = await req.json(); const e = (email || "").toLowerCase();
  const o = await getJSON<{ code: string; tries: number }>("otp:" + e);
  if (!o) return Response.json({ error: "Code expired" }, { status: 400 });
  if (o.code !== String(code).trim()) { o.tries++; if (o.tries >= 5) await del("otp:" + e); else await setJSON("otp:" + e, o, 600); return Response.json({ error: "Wrong code" }, { status: 400 }); }
  await del("otp:" + e); await setSession({ id: e, kind: "user", email: e }); return Response.json({ ok: true });
}
