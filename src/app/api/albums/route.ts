import { NextResponse } from "next/server";
import { createManualAlbum } from "@/lib/album-service";
import { isAdminAuthenticated } from "@/lib/crypto";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  const { data: albums, error } = await supabase
    .from("albums")
    .select("*, media_items(count)")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ albums });
}

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { title } = (await request.json()) as { title?: string };
    const album = await createManualAlbum(title || "");
    return NextResponse.json({ album }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create album";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
