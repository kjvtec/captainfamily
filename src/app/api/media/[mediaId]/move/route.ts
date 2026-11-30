import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/crypto";
import { moveDriveFile } from "@/lib/google-drive";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function PATCH(
  request: NextRequest,
  ctx: { params: Promise<{ mediaId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { mediaId } = await ctx.params;
  const { targetAlbumId } = (await request.json()) as { targetAlbumId?: string };

  if (!targetAlbumId) {
    return NextResponse.json({ error: "targetAlbumId is required" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();

  const { data: media, error: mediaErr } = await supabase
    .from("media_items")
    .select("id, album_id, drive_file_id, albums!inner(drive_folder_id)")
    .eq("id", mediaId)
    .single();

  if (mediaErr || !media) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }

  if (media.album_id === targetAlbumId) {
    return NextResponse.json({ ok: true });
  }

  const { data: targetAlbum, error: targetErr } = await supabase
    .from("albums")
    .select("id, drive_folder_id, cover_media_id")
    .eq("id", targetAlbumId)
    .single();

  if (targetErr || !targetAlbum) {
    return NextResponse.json({ error: "Target album not found" }, { status: 404 });
  }

  const sourceAlbum = Array.isArray(media.albums) ? media.albums[0] : media.albums;
  if (sourceAlbum?.drive_folder_id && targetAlbum.drive_folder_id) {
    await moveDriveFile(
      media.drive_file_id,
      sourceAlbum.drive_folder_id,
      targetAlbum.drive_folder_id
    );
  }

  await supabase
    .from("media_items")
    .update({ album_id: targetAlbumId })
    .eq("id", mediaId);

  if (!targetAlbum.cover_media_id) {
    await supabase
      .from("albums")
      .update({ cover_media_id: mediaId })
      .eq("id", targetAlbumId);
  }

  return NextResponse.json({ ok: true });
}
