import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, ExternalLink } from "lucide-react";
import AlbumTitleEditor from "@/components/AlbumTitleEditor";
import MediaGallery, { type GalleryMediaItem } from "@/components/MediaGallery";
import { isAdminAuthenticated } from "@/lib/crypto";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

export default async function AdminAlbumDetailPage(props: {
  params: Promise<{ albumId: string }>;
}) {
  await connection();
  if (!(await isAdminAuthenticated())) {
    redirect("/login");
  }

  const { albumId } = await props.params;
  const supabase = getSupabaseAdmin();

  const [{ data: album }, { data: media }, { data: allAlbums }] = await Promise.all([
    supabase
      .from("albums")
      .select("id, title, share_token, is_share_enabled, created_at")
      .eq("id", albumId)
      .single(),
    supabase
      .from("media_items")
      .select("id, file_name, media_type, mime_type, size_bytes, created_at")
      .eq("album_id", albumId)
      .order("created_at", { ascending: true }),
    supabase
      .from("albums")
      .select("id, title")
      .neq("id", albumId)
      .order("created_at", { ascending: false }),
  ]);

  if (!album) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              กลับหน้าจัดการ
            </Link>
            <div>
              <AlbumTitleEditor albumId={album.id} initialTitle={album.title} />
              <p className="text-xs text-slate-500">{(media || []).length} รายการ</p>
            </div>
          </div>

          {album.is_share_enabled && album.share_token && (
            <Link
              href={`/album/${album.share_token}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              เปิดหน้าแชร์สำหรับคนมีลิงก์
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <MediaGallery
          albumId={album.id}
          initialItems={(media || []) as GalleryMediaItem[]}
          isAdmin={true}
          otherAlbums={(allAlbums || []).map((a) => ({ id: a.id, title: a.title }))}
        />
      </main>
    </div>
  );
}
