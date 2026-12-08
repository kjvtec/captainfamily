import { generateShareToken } from "./crypto";
import { createDriveAlbumFolder } from "./google-drive";
import { getSupabaseAdmin } from "./supabase";

export interface AlbumRecord {
  id: string;
  title: string;
  drive_folder_id: string | null;
  line_group_id: string | null;
  share_token: string | null;
  is_share_enabled: boolean;
  cover_media_id: string | null;
  last_activity_at: string;
  created_at: string;
}

export interface MediaRecord {
  id: string;
  album_id: string;
  drive_file_id: string;
  file_name: string;
  media_type: "image" | "video";
  mime_type: string;
  size_bytes: number | null;
  line_message_id: string | null;
  uploaded_by: string | null;
  created_at: string;
}

export function formatDefaultAlbumTitle(date = new Date()): string {
  const formatted = new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
  return `อัลบั้ม ${formatted}`;
}

export async function getOrCreateActiveAlbumForGroup(groupId: string): Promise<{
  id: string;
  title: string;
  driveFolderId: string;
  shareToken: string;
  isNew: boolean;
}> {
  const supabase = getSupabaseAdmin();

  const { data: settings } = await supabase
    .from("app_settings")
    .select("album_window_minutes")
    .eq("id", 1)
    .single();

  const windowMinutes = settings?.album_window_minutes ?? 10;
  const defaultTitle = formatDefaultAlbumTitle();
  const newShareToken = generateShareToken();

  const { data, error } = await supabase.rpc("get_or_create_active_album", {
    p_group_id: groupId,
    p_default_title: defaultTitle,
    p_share_token: newShareToken,
    p_window_minutes: windowMinutes,
  });

  if (error || !data || data.length === 0) {
    throw new Error(`Failed to get or create active album: ${error?.message || "unknown error"}`);
  }

  const row = data[0] as {
    id: string;
    title: string;
    drive_folder_id: string | null;
    share_token: string;
    is_new: boolean;
  };

  let driveFolderId: string = row.drive_folder_id ?? "";
  if (!driveFolderId) {
    driveFolderId = await createDriveAlbumFolder(row.title);
    await supabase
      .from("albums")
      .update({ drive_folder_id: driveFolderId })
      .eq("id", row.id)
      .is("drive_folder_id", null);

    // Re-read in case a concurrent worker won the race
    const { data: refreshed } = await supabase
      .from("albums")
      .select("drive_folder_id")
      .eq("id", row.id)
      .single();
    if (refreshed?.drive_folder_id) {
      driveFolderId = refreshed.drive_folder_id;
    }
  }

  return {
    id: row.id,
    title: row.title,
    driveFolderId,
    shareToken: row.share_token,
    isNew: row.is_new,
  };
}

export async function createManualAlbum(title: string): Promise<AlbumRecord> {
  const supabase = getSupabaseAdmin();
  const cleanTitle = title.trim() || formatDefaultAlbumTitle();
  const driveFolderId = await createDriveAlbumFolder(cleanTitle);
  const shareToken = generateShareToken();

  const { data, error } = await supabase
    .from("albums")
    .insert({
      title: cleanTitle,
      drive_folder_id: driveFolderId,
      share_token: shareToken,
      is_share_enabled: true,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to create album: ${error?.message}`);
  }

  return data as AlbumRecord;
}

export async function insertMediaItem(params: {
  albumId: string;
  driveFileId: string;
  fileName: string;
  mediaType: "image" | "video";
  mimeType: string;
  sizeBytes: number | null;
  lineMessageId?: string | null;
  uploadedBy?: string | null;
}): Promise<MediaRecord> {
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("media_items")
    .insert({
      album_id: params.albumId,
      drive_file_id: params.driveFileId,
      file_name: params.fileName,
      media_type: params.mediaType,
      mime_type: params.mimeType,
      size_bytes: params.sizeBytes,
      line_message_id: params.lineMessageId ?? null,
      uploaded_by: params.uploadedBy ?? null,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to insert media item: ${error?.message}`);
  }

  // Set cover_media_id if album has none yet, or upgrade a video cover to an image cover
  const { data: albumRow } = await supabase
    .from("albums")
    .select("cover_media_id")
    .eq("id", params.albumId)
    .single();

  let shouldSetCover = !albumRow?.cover_media_id;
  if (!shouldSetCover && params.mediaType === "image" && albumRow?.cover_media_id) {
    const { data: currentCover } = await supabase
      .from("media_items")
      .select("media_type")
      .eq("id", albumRow.cover_media_id)
      .single();
    if (currentCover?.media_type === "video") {
      shouldSetCover = true;
    }
  }

  await supabase
    .from("albums")
    .update({
      ...(shouldSetCover ? { cover_media_id: data.id } : {}),
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", params.albumId);

  return data as MediaRecord;
}
