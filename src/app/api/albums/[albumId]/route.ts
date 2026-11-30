import { NextRequest, NextResponse } from "next/server";
import { generateShareToken, isAdminAuthenticated } from "@/lib/crypto";
import { deleteDriveFileOrFolder, renameDriveFileOrFolder } from "@/lib/google-drive";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function PATCH(
  request: NextRequest,
  ctx: { params: Promise<{ albumId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { albumId } = await ctx.params;
  const body = (await request.json()) as {
    title?: string;
    isShareEnabled?: boolean;
    regenerateShareToken?: boolean;
  };

  const supabase = getSupabaseAdmin();
  const { data: existing, error: fetchError } = await supabase
    .from("albums")
    .select("*")
    .eq("id", albumId)
    .single();

  if (fetchError || !existing) {
    return NextResponse.json({ error: "Album not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {};

  if (typeof body.title === "string" && body.title.trim()) {
    const newTitle = body.title.trim();
    updates.title = newTitle;
    if (existing.drive_folder_id) {
      try {
        await renameDriveFileOrFolder(existing.drive_folder_id, newTitle);
      } catch (err) {
        console.warn("[Rename Album] Drive folder rename failed:", err);
      }
    }
  }

  if (typeof body.isShareEnabled === "boolean") {
    updates.is_share_enabled = body.isShareEnabled;
  }

  if (body.regenerateShareToken) {
    updates.share_token = generateShareToken();
    updates.is_share_enabled = true;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ album: existing });
  }

  const { data: updated, error: updateError } = await supabase
    .from("albums")
    .update(updates)
    .eq("id", albumId)
    .select("*")
    .single();

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({ album: updated });
}

export async function DELETE(
  _request: NextRequest,
  ctx: { params: Promise<{ albumId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { albumId } = await ctx.params;
  const supabase = getSupabaseAdmin();

  const { data: existing, error } = await supabase
    .from("albums")
    .select("id, drive_folder_id")
    .eq("id", albumId)
    .single();

  if (error || !existing) {
    return NextResponse.json({ error: "Album not found" }, { status: 404 });
  }

  if (existing.drive_folder_id) {
    try {
      await deleteDriveFileOrFolder(existing.drive_folder_id);
    } catch (err) {
      console.warn("[Delete Album] Drive folder delete warning:", err);
    }
  }

  await supabase.from("albums").delete().eq("id", albumId);

  return NextResponse.json({ ok: true });
}
