import { NextResponse } from "next/server";
import { clearAdminSessionCookie } from "@/lib/crypto";

export async function POST() {
  const cleared = clearAdminSessionCookie();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cleared.name, cleared.value, cleared.options);
  return res;
}
