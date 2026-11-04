import { cookies } from "next/headers";
export async function POST() { (await cookies()).delete("infin_s"); return Response.json({ ok: true }); }
