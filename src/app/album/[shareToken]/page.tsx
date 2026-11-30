import Link from "next/link";
import { connection } from "next/server";
import { Calendar, FolderOpen, Images, Pencil, ShieldOff, SlidersHorizontal } from "lucide-react";
import AlbumTitleEditor from "@/components/AlbumTitleEditor";
import MediaGallery, { type GalleryMediaItem } from "@/components/MediaGallery";
import { isAdminAuthenticated } from "@/lib/crypto";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

export default async function SharedAlbumPage(props: {
  params: Promise<{ shareToken: string }>;
}) {
  await connection();
  const { shareToken } = await props.params;
  const supabase = getSupabaseAdmin();

  const { data: album } = await supabase
    .from("albums")
    .select("id, title, share_token, is_share_enabled, created_at")
    .eq("share_token", shareToken)
    .eq("is_share_enabled", true)
    .single();

  if (!album) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
        <div className="max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <ShieldOff className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">ไม่พบอัลบั้มนี้</h1>
          <p className="text-sm text-slate-600">
            ลิงก์อัลบั้มอาจไม่ถูกต้อง หมดอายุ หรือถูกเจ้าของปิดการแชร์แล้ว
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-block rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              เข้าสู่ระบบแอดมิน
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const { data: media } = await supabase
    .from("media_items")
    .select("id, file_name, media_type, mime_type, size_bytes, created_at")
    .eq("album_id", album.id)
    .order("created_at", { ascending: true });

  const items = (media || []) as GalleryMediaItem[];
  const isAdmin = await isAdminAuthenticated();
  const otherAlbums = isAdmin
    ? (
        (
          await supabase
            .from("albums")
            .select("id, title")
            .neq("id", album.id)
            .order("created_at", { ascending: false })
        ).data || []
      ).map((a) => ({ id: a.id, title: a.title }))
    : [];
  const dateLabel = new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(album.created_at));

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
              Family LINE Gallery
            </p>
            <div className="mt-1">
              {isAdmin ? (
                <AlbumTitleEditor albumId={album.id} initialTitle={album.title} />
              ) : (
                <h1 className="text-2xl font-bold text-slate-900">{album.title}</h1>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {dateLabel}
              </span>
              <span className="inline-flex items-center gap-1">
                <Images className="h-3.5 w-3.5" />
                {items.length} รายการ
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              อัลบั้มทั้งหมด
            </Link>

            {isAdmin ? (
              <Link
                href={`/admin/albums/${album.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-teal-800"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                จัดการรูป / อัปโหลดเพิ่ม
              </Link>
            ) : (
              <Link
                href={`/login?next=${encodeURIComponent(`/album/${shareToken}`)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <Pencil className="h-3.5 w-3.5" />
                แก้ไขอัลบั้ม
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <MediaGallery
          albumId={album.id}
          initialItems={items}
          shareToken={shareToken}
          isAdmin={isAdmin}
          otherAlbums={otherAlbums}
        />
      </main>
    </div>
  );
}
