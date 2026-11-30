import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/crypto";

export async function POST() {
  const adminCleared = clearSessionCookie("admin");
  const systemCleared = clearSessionCookie("system");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(adminCleared.name, adminCleared.value, adminCleared.options);
  res.cookies.set(systemCleared.name, systemCleared.value, systemCleared.options);
  return res;
}
