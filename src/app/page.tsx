import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { FolderHeart, Images, Settings, Share2 } from "lucide-react";
import { isAdminAuthenticated } from "@/lib/crypto";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

export default async function HomePage() {
  await connection();
  if (!(await isAdminAuthenticated())) {
    redirect("/login");
  }

  const supabase = getSupabaseAdmin();
  const { data: albums } = await supabase
    .from("albums")
    .select("id, title, share_token, is_share_enabled, cover_media_id, created_at, media_items(count)")
    .order("created_at", { ascending: false });

  const albumList = albums || [];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white">
              <FolderHeart className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">คลังรูปครอบครัว</h1>
              <p className="text-xs text-slate-500">อัลบั้มทั้งหมดจากกลุ่ม LINE และ Google Drive</p>
            </div>
          </div>

          <Link
            href="/admin"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            <Settings className="h-4 w-4" />
            จัดการระบบ
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {albumList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-slate-600">ยังไม่มีอัลบั้มในระบบ</p>
            <p className="mt-1 text-sm text-slate-500">
              เชื่อมต่อ Google Drive ในหน้าจัดการระบบ หรือส่งรูปเข้ากลุ่ม LINE เพื่อเริ่มสร้างอัลบั้มอัตโนมัติ
            </p>
            <Link
              href="/admin"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              ไปหน้าจัดการระบบ
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {albumList.map((album, idx) => {
              const countObj = Array.isArray(album.media_items)
                ? album.media_items[0]
                : album.media_items;
              const itemCount =
                countObj && typeof countObj === "object" && "count" in countObj
                  ? Number(countObj.count)
                  : 0;
              const dateLabel = new Intl.DateTimeFormat("th-TH", {
                timeZone: "Asia/Bangkok",
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(album.created_at));

              return (
                <article
                  key={album.id}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:shadow-md"
                >
                  <Link href={`/admin/albums/${album.id}`} className="block">
                    <div className="aspect-video w-full overflow-hidden bg-slate-200">
                      {album.cover_media_id ? (
                        <img
                          src={`/api/media/${album.cover_media_id}?thumb=1`}
                          alt={album.title}
                          fetchPriority={idx < 2 ? "high" : undefined}
                          loading={idx >= 2 ? "lazy" : undefined}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <Images className="h-10 w-10" />
                        </div>
                      )}
                    </div>
                    <div className="p-4">
                      <h2 className="truncate text-base font-semibold text-slate-900">
                        {album.title}
                      </h2>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                        <span>{dateLabel}</span>
                        <span>{itemCount} รายการ</span>
                      </div>
                    </div>
                  </Link>

                  {album.is_share_enabled && album.share_token && (
                    <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs">
                      <span className="text-teal-700 font-medium">เปิดแชร์ลิงก์อยู่</span>
                      <Link
                        href={`/album/${album.share_token}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-teal-700"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        เปิดลิงก์แชร์
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
