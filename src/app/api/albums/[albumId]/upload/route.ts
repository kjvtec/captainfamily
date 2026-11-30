import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { insertMediaItem } from "@/lib/album-service";
import { isAdminAuthenticated } from "@/lib/crypto";
import { createDriveAlbumFolder, uploadStreamToDrive } from "@/lib/google-drive";
import { getSupabaseAdmin } from "@/lib/supabase";

export const maxDuration = 60;

export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ albumId: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { albumId } = await ctx.params;
  const supabase = getSupabaseAdmin();

  const { data: album, error } = await supabase
    .from("albums")
    .select("id, title, drive_folder_id")
    .eq("id", albumId)
    .single();

  if (error || !album) {
    return NextResponse.json({ error: "Album not found" }, { status: 404 });
  }

  let folderId = album.drive_folder_id;
  if (!folderId) {
    folderId = await createDriveAlbumFolder(album.title);
    await supabase.from("albums").update({ drive_folder_id: folderId }).eq("id", albumId);
  }

  const formData = await request.formData();
  const files = formData.getAll("files").filter((f): f is File => f instanceof File);

  if (files.length === 0) {
    return NextResponse.json({ error: "No files provided" }, { status: 400 });
  }

  const uploadedItems = [];

  for (const file of files) {
    const mimeType = file.type || "application/octet-stream";
    if (!mimeType.startsWith("image/") && !mimeType.startsWith("video/")) {
      continue;
    }

    const mediaType = mimeType.startsWith("video/") ? "video" : "image";
    const buffer = Buffer.from(await file.arrayBuffer());
    const stream = Readable.from(buffer);

    const driveFile = await uploadStreamToDrive({
      folderId,
      fileName: file.name || `${mediaType}_${Date.now()}`,
      mimeType,
      body: stream,
    });

    const record = await insertMediaItem({
      albumId,
      driveFileId: driveFile.id,
      fileName: file.name || `${mediaType}_${Date.now()}`,
      mediaType,
      mimeType,
      sizeBytes: driveFile.sizeBytes ?? file.size,
      uploadedBy: "admin-web",
    });

    uploadedItems.push(record);
  }

  return NextResponse.json({ uploaded: uploadedItems }, { status: 201 });
}
