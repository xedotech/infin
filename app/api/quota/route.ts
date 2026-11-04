import { getSession, authConfig } from "@/lib/session"; import { quota, clientIp } from "@/lib/limits"; import { redis } from "@/lib/store";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = await getSession();
  return Response.json({ session: s, auth: authConfig(), storage: redis ? "upstash" : "memory", quota: s ? await quota(s, clientIp(req.headers)) : null });
}
