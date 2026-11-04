import { Redis } from "@upstash/redis";
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const redis = url && token ? new Redis({ url, token }) : null;
const mem = new Map<string, { v: any; exp: number }>();
export async function incr(key: string, ttl: number): Promise<number> {
  if (redis) { const n = await redis.incr(key); if (n === 1) await redis.expire(key, ttl); return n; }
  const e = mem.get(key); const now = Date.now();
  if (!e || e.exp < now) { mem.set(key, { v: 1, exp: now + ttl * 1000 }); return 1; }
  e.v++; return e.v;
}
export async function getNum(key: string): Promise<number> {
  if (redis) return Number((await redis.get(key)) || 0);
  const e = mem.get(key); return e && e.exp > Date.now() ? e.v : 0;
}
export async function setJSON(key: string, val: any, ttl?: number) {
  if (redis) return ttl ? redis.set(key, JSON.stringify(val), { ex: ttl }) : redis.set(key, JSON.stringify(val));
  mem.set(key, { v: val, exp: ttl ? Date.now() + ttl * 1000 : Infinity });
}
export async function getJSON<T = any>(key: string): Promise<T | null> {
  if (redis) { const v: any = await redis.get(key); return v == null ? null : typeof v === "string" ? JSON.parse(v) : v; }
  const e = mem.get(key); return e && e.exp > Date.now() ? e.v : null;
}
export async function del(key: string) { if (redis) await redis.del(key); else mem.delete(key); }
