import { NextResponse } from "next/server";
import { createAdminSessionCookie, verifyAdminPin } from "@/lib/crypto";

export async function POST(request: Request) {
  try {
    const { pin } = (await request.json()) as { pin?: string };
    if (!pin || !verifyAdminPin(pin)) {
      return NextResponse.json({ error: "รหัส PIN ไม่ถูกต้อง" }, { status: 401 });
    }

    const session = createAdminSessionCookie();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(session.name, session.value, session.options);
    return res;
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
}
