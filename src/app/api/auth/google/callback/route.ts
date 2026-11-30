import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { isSystemAdminAuthenticated } from "@/lib/crypto";
import { getAppUrl } from "@/lib/env";
import { handleGoogleOAuthCallback } from "@/lib/google-drive";

export async function GET(request: NextRequest) {
  const appUrl = getAppUrl();

  if (!(await isSystemAdminAuthenticated())) {
    return NextResponse.redirect(`${appUrl}/admin`);
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const cookieStore = await cookies();
  const expectedState = cookieStore.get("google_oauth_state")?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(`${appUrl}/admin?error=invalid_oauth_state`);
  }

  try {
    await handleGoogleOAuthCallback(code);
    const res = NextResponse.redirect(`${appUrl}/admin?connected=1`);
    res.cookies.delete("google_oauth_state");
    return res;
  } catch (err) {
    console.error("[Google OAuth Callback] Error:", err);
    return NextResponse.redirect(`${appUrl}/admin?error=oauth_failed`);
  }
}
