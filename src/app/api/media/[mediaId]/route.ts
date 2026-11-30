import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/crypto";
import {
  deleteDriveFileOrFolder,
  fetchDriveMediaResponse,
  fetchDriveThumbnailResponse,
} from "@/lib/google-drive";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ mediaId: string }> }
) {
  const { mediaId } = await ctx.params;
  const token = request.nextUrl.searchParams.get("token");
  const isThumb = request.nextUrl.searchParams.get("thumb") === "1";
  const isDownload = request.nextUrl.searchParams.get("download") === "1";

  const supabase = getSupabaseAdmin();
  const { data: media, error } = await supabase
    .from("media_items")
    .select(
      "id, drive_file_id, file_name, media_type, mime_type, albums!inner(id, share_token, is_share_enabled)"
    )
    .eq("id", mediaId)
    .single();

  if (error || !media) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }

  const albumInfo = Array.isArray(media.albums) ? media.albums[0] : media.albums;
  const isAdmin = await isAdminAuthenticated();
  const hasValidShareToken =
    Boolean(token) &&
    Boolean(albumInfo?.is_share_enabled) &&
    albumInfo?.share_token === token;

  if (!isAdmin && !hasValidShareToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    if (isThumb) {
      const thumbRes = await fetchDriveThumbnailResponse(media.drive_file_id);
      if (thumbRes && thumbRes.body) {
        return new NextResponse(thumbRes.body, {
          status: 200,
          headers: {
            "Content-Type": thumbRes.headers.get("content-type") || "image/jpeg",
            "Cache-Control": "private, max-age=86400, immutable",
          },
        });
      }
      // If video has no thumbnail yet, return 404 so UI shows video placeholder
      if (media.media_type === "video") {
        return NextResponse.json({ error: "Thumbnail unavailable" }, { status: 404 });
      }
    }

    const rangeHeader = request.headers.get("range");
    const driveRes = await fetchDriveMediaResponse(media.drive_file_id, rangeHeader);

    if (!driveRes.ok && driveRes.status !== 206) {
      return NextResponse.json({ error: "Failed to load media from Drive" }, { status: 502 });
    }

    const headers = new Headers();
    headers.set("Content-Type", driveRes.headers.get("content-type") || media.mime_type);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "private, max-age=86400, immutable");

    const contentLength = driveRes.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);

    const contentRange = driveRes.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);

    if (isDownload) {
      headers.set(
        "Content-Disposition",
        `attachment; filename*=UTF-8''${encodeURIComponent(media.file_name)}`
      );
    }

    return new NextResponse(driveRes.body, {
      status: driveRes.status,
      headers,
    });
  } catch (err) {
    console.error("[Media Proxy] Error:", err);
    return NextResponse.json({ error: "Error streaming media" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  ctx: { params: Promise<{ mediaId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { mediaId } = await ctx.params;
  const supabase = getSupabaseAdmin();

  const { data: media, error } = await supabase
    .from("media_items")
    .select("id, album_id, drive_file_id")
    .eq("id", mediaId)
    .single();

  if (error || !media) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }

  try {
    await deleteDriveFileOrFolder(media.drive_file_id);
  } catch (err) {
    console.warn("[Delete Media] Drive delete warning:", err);
  }

  await supabase.from("media_items").delete().eq("id", mediaId);

  // Refresh cover if deleted media was the cover
  const { data: album } = await supabase
    .from("albums")
    .select("cover_media_id")
    .eq("id", media.album_id)
    .single();

  if (album?.cover_media_id === mediaId) {
    const { data: nextMedia } = await supabase
      .from("media_items")
      .select("id")
      .eq("album_id", media.album_id)
      .order("created_at", { ascending: true })
      .limit(1)
      .single();

    await supabase
      .from("albums")
      .update({ cover_media_id: nextMedia?.id ?? null })
      .eq("id", media.album_id);
  }

  return NextResponse.json({ ok: true });
}
