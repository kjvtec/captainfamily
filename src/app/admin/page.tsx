import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import AdminDashboard, { type AdminAlbumItem } from "@/components/AdminDashboard";
import SystemPinForm from "@/components/SystemPinForm";
import { isAdminAuthenticated, isSystemAdminAuthenticated } from "@/lib/crypto";
import { getAllowedLineGroupIds, getAppUrl } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

export default async function AdminPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  if (!(await isAdminAuthenticated())) {
    redirect("/login");
  }

  if (!(await isSystemAdminAuthenticated())) {
    return <SystemPinForm />;
  }

  const searchParams = await props.searchParams;
  let flashMessage: string | null = null;
  if (searchParams.connected === "1") {
    flashMessage = "เชื่อมต่อ Google Drive สำเร็จแล้ว และสร้างโฟลเดอร์แบบจำกัดสิทธิ์เรียบร้อย";
  } else if (searchParams.error) {
    flashMessage = `เกิดข้อผิดพลาดในการเชื่อมต่อ Google Drive (${String(searchParams.error)})`;
  }

  const supabase = getSupabaseAdmin();
  const [{ data: settings }, { data: albums }] = await Promise.all([
    supabase
      .from("app_settings")
      .select("google_email, drive_root_folder_id, drive_root_folder_name")
      .eq("id", 1)
      .single(),
    supabase
      .from("albums")
      .select("id, title, share_token, is_share_enabled, drive_folder_id, line_group_id, created_at, media_items(count)")
      .order("created_at", { ascending: false }),
  ]);

  const formattedAlbums: AdminAlbumItem[] = (albums || []).map((a) => {
    const countObj = Array.isArray(a.media_items) ? a.media_items[0] : a.media_items;
    const mediaCount =
      countObj && typeof countObj === "object" && "count" in countObj
        ? Number(countObj.count)
        : 0;
    return {
      id: a.id,
      title: a.title,
      share_token: a.share_token,
      is_share_enabled: a.is_share_enabled,
      drive_folder_id: a.drive_folder_id,
      line_group_id: a.line_group_id,
      created_at: a.created_at,
      mediaCount,
    };
  });

  const allowedLineGroupIds = Array.from(getAllowedLineGroupIds());

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              หน้าแกลเลอรี
            </Link>
            <h1 className="text-lg font-bold text-slate-900">จัดการระบบและอัลบั้ม</h1>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <AdminDashboard
          initialAlbums={formattedAlbums}
          googleEmail={settings?.google_email ?? null}
          driveRootFolderId={settings?.drive_root_folder_id ?? null}
          driveRootFolderName={settings?.drive_root_folder_name ?? null}
          allowedLineGroupIds={allowedLineGroupIds}
          appUrl={getAppUrl()}
          flashMessage={flashMessage}
        />
      </main>
    </div>
  );
}
