import { incr, getNum } from "./store";
import type { Session } from "./session";
import { userKey } from "./session";
// OpenRouter free-model caps for this key: 50 req/day (UTC) and 20 req/min while <10 credits purchased; 1000/day after.
export const GLOBAL_DAY = Number(process.env.GLOBAL_DAILY_CAP || 45);
export const GLOBAL_MIN = Number(process.env.GLOBAL_MINUTE_CAP || 15);
export const USER_DAY = Number(process.env.USER_DAILY_CAP || 10);
export const ANON_DAY = Number(process.env.ANON_DAILY_CAP || 3);
export const USER_MIN = 4;
export const IP_DAY = Number(process.env.IP_DAILY_CAP || 12);
const day = () => new Date().toISOString().slice(0, 10);
const min = () => Math.floor(Date.now() / 60000);
const secsToMidnight = () => { const d = new Date(); return 86400 - (d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds()); };
export async function quota(s: Session, ip: string) {
  const cap = s.kind === "user" ? USER_DAY : ANON_DAY;
  const [u, g] = await Promise.all([getNum(`q:${day()}:${userKey(s)}`), getNum(`g:${day()}`)]);
  return { userUsed: u, userCap: cap, userLeft: Math.max(0, cap - u), globalUsed: g, globalCap: GLOBAL_DAY, globalLeft: Math.max(0, GLOBAL_DAY - g), resetsInSec: secsToMidnight(), kind: s.kind };
}
export async function consume(s: Session, ip: string): Promise<string | null> {
  const cap = s.kind === "user" ? USER_DAY : ANON_DAY; const t = secsToMidnight() + 60;
  if ((await getNum(`g:${day()}`)) >= GLOBAL_DAY) return "The shared daily budget is used up. It resets at 00:00 UTC (1:00 AM WAT).";
  if ((await getNum(`q:${day()}:${userKey(s)}`)) >= cap) return s.kind === "anon" ? "Trial used up. Sign in for more messages." : "You've used today's messages. They reset at 00:00 UTC.";
  if ((await getNum(`ip:${day()}:${ip}`)) >= IP_DAY) return "Too many requests from this network today.";
  if ((await incr(`gm:${min()}`, 70)) > GLOBAL_MIN) return "Busy right now, try again in a minute.";
  if ((await incr(`um:${min()}:${userKey(s)}`, 70)) > USER_MIN) return "Slow down a little, try again in a minute.";
  await Promise.all([incr(`g:${day()}`, t), incr(`q:${day()}:${userKey(s)}`, t), incr(`ip:${day()}:${ip}`, t)]);
  return null;
}
export const clientIp = (h: Headers) => (h.get("x-forwarded-for") || "").split(",")[0].trim() || "0";
