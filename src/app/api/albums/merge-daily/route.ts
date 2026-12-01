import { NextResponse } from "next/server";
import { isSystemAdminAuthenticated } from "@/lib/crypto";
import {
  deleteDriveFileOrFolder,
  moveDriveFile,
  renameDriveFileOrFolder,
} from "@/lib/google-drive";
import { getSupabaseAdmin } from "@/lib/supabase";

export const maxDuration = 60;

function getBangkokDateKey(isoString: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(isoString));
}

export async function POST() {
  if (!(await isSystemAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  const { data: albums, error } = await supabase
    .from("albums")
    .select(
      "id, title, line_group_id, drive_folder_id, cover_media_id, created_at, media_items(id, media_type, drive_file_id)"
    )
    .order("created_at", { ascending: true });

  if (error || !albums) {
    return NextResponse.json(
      { error: error?.message || "Failed to load albums" },
      { status: 500 }
    );
  }

  const buckets = new Map<string, typeof albums>();
  for (const album of albums) {
    if (!album.line_group_id) continue;
    const key = `${album.line_group_id}:${getBangkokDateKey(album.created_at)}`;
    const list = buckets.get(key) || [];
    list.push(album);
    buckets.set(key, list);
  }

  let mergedGroups = 0;
  let movedFiles = 0;
  let removedAlbums = 0;

  for (const list of buckets.values()) {
    if (list.length <= 1) continue;

    mergedGroups++;
    const [target, ...duplicates] = list;

    for (const dup of duplicates) {
      const items = dup.media_items || [];
      for (const item of items) {
        if (target.drive_folder_id && dup.drive_folder_id) {
          try {
            await moveDriveFile(
              item.drive_file_id,
              dup.drive_folder_id,
              target.drive_folder_id
            );
          } catch (err) {
            console.warn("[Merge Daily] Drive move warning:", err);
          }
        }
        await supabase
          .from("media_items")
          .update({ album_id: target.id })
          .eq("id", item.id);
        movedFiles++;
      }

      if (dup.drive_folder_id) {
        try {
          await deleteDriveFileOrFolder(dup.drive_folder_id);
        } catch (err) {
          console.warn("[Merge Daily] Drive delete folder warning:", err);
        }
      }

      await supabase.from("albums").delete().eq("id", dup.id);
      removedAlbums++;
    }

    // Strip trailing HH:mm from default titles like "อัลบั้ม 1 ธ.ค. 2569 09:17"
    const cleanedTitle = target.title.replace(/\s+\d{2}:\d{2}$/, "").trim();
    const updates: Record<string, unknown> = {};
    if (cleanedTitle && cleanedTitle !== target.title) {
      updates.title = cleanedTitle;
      if (target.drive_folder_id) {
        try {
          await renameDriveFileOrFolder(target.drive_folder_id, cleanedTitle);
        } catch (err) {
          console.warn("[Merge Daily] Drive rename warning:", err);
        }
      }
    }

    // Prefer an image as cover_media_id if target currently has no cover or a video cover
    const { data: firstImage } = await supabase
      .from("media_items")
      .select("id")
      .eq("album_id", target.id)
      .eq("media_type", "image")
      .order("created_at", { ascending: true })
      .limit(1)
      .single();

    if (firstImage?.id) {
      updates.cover_media_id = firstImage.id;
    }

    if (Object.keys(updates).length > 0) {
      await supabase.from("albums").update(updates).eq("id", target.id);
    }
  }

  return NextResponse.json({
    ok: true,
    mergedGroups,
    movedFiles,
    removedAlbums,
  });
}
