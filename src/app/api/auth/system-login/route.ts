import { NextResponse } from "next/server";
import {
  createSessionCookie,
  isAdminAuthenticated,
  verifySystemAdminPin,
} from "@/lib/crypto";

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { pin } = (await request.json()) as { pin?: string };
    if (!pin || !verifySystemAdminPin(pin)) {
      return NextResponse.json({ error: "รหัสจัดการระบบไม่ถูกต้อง" }, { status: 401 });
    }

    const session = createSessionCookie("system");
    const res = NextResponse.json({ ok: true });
    res.cookies.set(session.name, session.value, session.options);
    return res;
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
}
