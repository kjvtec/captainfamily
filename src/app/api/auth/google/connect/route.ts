import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isSystemAdminAuthenticated } from "@/lib/crypto";
import { getAppUrl } from "@/lib/env";
import { getGoogleAuthUrl } from "@/lib/google-drive";

export async function GET() {
  if (!(await isSystemAdminAuthenticated())) {
    return NextResponse.redirect(`${getAppUrl()}/admin`);
  }

  const state = crypto.randomBytes(16).toString("base64url");
  const url = getGoogleAuthUrl(state);

  const res = NextResponse.redirect(url);
  res.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
