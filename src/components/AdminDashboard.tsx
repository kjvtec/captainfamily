"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  FolderPlus,
  HardDrive,
  Link2Off,
  LogOut,
  MessageSquare,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";

export interface AdminAlbumItem {
  id: string;
  title: string;
  share_token: string | null;
  is_share_enabled: boolean;
  drive_folder_id: string | null;
  line_group_id?: string | null;
  created_at: string;
  mediaCount: number;
}

interface AdminDashboardProps {
  initialAlbums: AdminAlbumItem[];
  googleEmail: string | null;
  driveRootFolderId: string | null;
  driveRootFolderName: string | null;
  allowedLineGroupIds: string[];
  appUrl: string;
  flashMessage?: string | null;
}

export default function AdminDashboard({
  initialAlbums,
  googleEmail,
  driveRootFolderId,
  driveRootFolderName,
  allowedLineGroupIds,
  appUrl,
  flashMessage,
}: AdminDashboardProps) {
  const router = useRouter();
  const [albums, setAlbums] = useState<AdminAlbumItem[]>(initialAlbums);
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleCreateAlbum(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/albums", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle.trim() }),
      });
      const data = (await res.json()) as { album?: AdminAlbumItem; error?: string };
      if (!res.ok || !data.album) throw new Error(data.error || "สร้างอัลบั้มไม่สำเร็จ");

      setAlbums((prev) => [{ ...data.album!, mediaCount: 0 }, ...prev]);
      setNewTitle("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setCreating(false);
    }
  }

  async function handleRename(albumId: string) {
    if (!editingTitle.trim()) return;
    setBusyId(albumId);
    try {
      const res = await fetch(`/api/albums/${albumId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editingTitle.trim() }),
      });
      const data = (await res.json()) as { album?: AdminAlbumItem; error?: string };
      if (!res.ok || !data.album) throw new Error(data.error || "เปลี่ยนชื่อไม่สำเร็จ");

      setAlbums((prev) =>
        prev.map((a) => (a.id === albumId ? { ...a, title: data.album!.title } : a))
      );
      setEditingId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleShare(album: AdminAlbumItem) {
    setBusyId(album.id);
    try {
      const res = await fetch(`/api/albums/${album.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isShareEnabled: !album.is_share_enabled }),
      });
      const data = (await res.json()) as { album?: AdminAlbumItem; error?: string };
      if (!res.ok || !data.album) throw new Error(data.error || "อัปเดตไม่สำเร็จ");

      setAlbums((prev) =>
        prev.map((a) =>
          a.id === album.id
            ? { ...a, is_share_enabled: data.album!.is_share_enabled }
            : a
        )
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRegenerateLink(albumId: string) {
    if (!confirm("สร้างลิงก์แชร์ใหม่? ลิงก์เดิมจะใช้งานไม่ได้ทันที")) return;
    setBusyId(albumId);
    try {
      const res = await fetch(`/api/albums/${albumId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateShareToken: true }),
      });
      const data = (await res.json()) as { album?: AdminAlbumItem; error?: string };
      if (!res.ok || !data.album) throw new Error(data.error || "สร้างลิงก์ใหม่ไม่สำเร็จ");

      setAlbums((prev) =>
        prev.map((a) =>
          a.id === albumId
            ? {
                ...a,
                share_token: data.album!.share_token,
                is_share_enabled: true,
              }
            : a
        )
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteAlbum(albumId: string) {
    if (!confirm("ลบอัลบั้มนี้และรูปภาพทั้งหมดใน Google Drive โฟลเดอร์นี้ใช่ไหม?")) return;
    setBusyId(albumId);
    try {
      const res = await fetch(`/api/albums/${albumId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("ลบอัลบั้มไม่สำเร็จ");
      setAlbums((prev) => prev.filter((a) => a.id !== albumId));
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopyLink(album: AdminAlbumItem) {
    if (!album.share_token) return;
    const url = `${appUrl}/album/${album.share_token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(album.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleMergeDaily() {
    if (
      !confirm(
        "รวมอัลบั้มที่สร้างในวันเดียวกัน (จากกลุ่ม LINE เดียวกัน) เข้าด้วยกันใช่ไหม?"
      )
    ) {
      return;
    }
    setBusyId("merge-daily");
    try {
      const res = await fetch("/api/albums/merge-daily", { method: "POST" });
      const data = (await res.json()) as {
        mergedGroups?: number;
        movedFiles?: number;
        removedAlbums?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "รวมอัลบั้มไม่สำเร็จ");
      alert(
        `รวมอัลบั้มเสร็จแล้ว (${data.mergedGroups ?? 0} วัน, ย้าย ${data.movedFiles ?? 0} ไฟล์, ลบอัลบั้มซ้ำ ${data.removedAlbums ?? 0} อัลบั้ม)`
      );
      router.refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {flashMessage && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
          {flashMessage}
        </div>
      )}

      {/* Google Drive Connection Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <HardDrive className="h-5 w-5 text-teal-700" />
              การเชื่อมต่อ Google Drive (Isolated Scope: drive.file)
            </div>
            {googleEmail && driveRootFolderId ? (
              <div className="space-y-1 text-sm text-slate-600">
                <p>
                  เชื่อมต่อแล้วกับบัญชี: <span className="font-medium text-slate-900">{googleEmail}</span>
                </p>
                <p>
                  โฟลเดอร์หลัก:{" "}
                  <span className="font-medium text-slate-900">
                    {driveRootFolderName || "Family Line Photos"}
                  </span>{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                    {driveRootFolderId}
                  </code>
                </p>
                <p className="text-xs text-teal-700">
                  สิทธิ์ถูกจำกัดเฉพาะโฟลเดอร์ที่แอปสร้างขึ้นเท่านั้น ไม่สามารถเข้าดูโฟลเดอร์อื่นใน Drive ได้
                </p>
              </div>
            ) : (
              <p className="text-sm text-amber-700">
                ยังไม่ได้เชื่อมต่อ Google Drive กรุณาเชื่อมต่อก่อนใช้งานรับรูปจาก LINE หรืออัปโหลด
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/api/auth/google/connect"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800"
            >
              {googleEmail ? "เชื่อมต่อใหม่ / เปลี่ยนบัญชี" : "เชื่อมต่อ Google Drive"}
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-4 w-4" />
              ออกจากระบบ
            </button>
          </div>
        </div>
      </section>

      {/* LINE Group Whitelist Info */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <MessageSquare className="h-5 w-5 text-teal-700" />
            กลุ่ม LINE ที่ได้รับอนุญาต (ALLOWED_LINE_GROUP_IDS)
          </div>
          {allowedLineGroupIds.length > 0 ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {allowedLineGroupIds.map((gid) => (
                <div
                  key={gid}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-mono text-slate-800"
                >
                  <span>{gid}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(gid);
                      setCopiedId(`gid:${gid}`);
                      setTimeout(() => setCopiedId(null), 2000);
                    }}
                    className="text-slate-500 hover:text-teal-700"
                    title="คัดลอก Group ID"
                  >
                    {copiedId === `gid:${gid}` ? (
                      <Check className="h-3.5 w-3.5 text-teal-700" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-amber-700">
              ยังไม่ได้ตั้งค่า ALLOWED_LINE_GROUP_IDS (บอทจะไม่รับรูปจากกลุ่มใดๆ)
            </p>
          )}
          <p className="text-xs text-slate-500">
            หากต้องการเปลี่ยนหรือเพิ่มกลุ่ม ให้แก้ค่า{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5">ALLOWED_LINE_GROUP_IDS</code>{" "}
            ใน Vercel Environment Variables (คั่นด้วยเครื่องหมายจุลภาค , หากมีหลายกลุ่ม)
          </p>
        </div>
      </section>

      {/* Create Album */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-3 text-base font-semibold text-slate-900">สร้างอัลบั้มใหม่ด้วยตนเอง</h2>
        <form onSubmit={handleCreateAlbum} className="flex flex-wrap gap-3">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="เช่น ทริปเชียงใหม่ พ.ย. 2569"
            className="min-w-[240px] flex-1 rounded-xl border border-slate-300 px-4 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <button
            type="submit"
            disabled={creating || !googleEmail}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <FolderPlus className="h-4 w-4" />
            {creating ? "กำลังสร้าง..." : "สร้างอัลบั้ม"}
          </button>
        </form>
      </section>

      {/* Albums Table / List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            อัลบั้มทั้งหมด ({albums.length})
          </h2>
          <button
            type="button"
            disabled={busyId === "merge-daily"}
            onClick={handleMergeDaily}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {busyId === "merge-daily" ? "กำลังรวมอัลบั้ม..." : "รวมอัลบั้มรายวัน"}
          </button>
        </div>

        {albums.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            ยังไม่มีอัลบั้ม
          </div>
        ) : (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {albums.map((album) => (
              <div
                key={album.id}
                className="flex flex-wrap items-center justify-between gap-4 p-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  {editingId === album.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-1 text-sm"
                      />
                      <button
                        type="button"
                        disabled={busyId === album.id}
                        onClick={() => handleRename(album.id)}
                        className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-medium text-white"
                      >
                        บันทึก
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-600"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/admin/albums/${album.id}`}
                        className="truncate text-base font-semibold text-slate-900 hover:text-teal-700"
                      >
                        {album.title}
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(album.id);
                          setEditingTitle(album.title);
                        }}
                        aria-label="แก้ไขชื่ออัลบั้ม"
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span>{album.mediaCount} รายการ</span>
                    <span>•</span>
                    <span>
                      {new Intl.DateTimeFormat("th-TH", {
                        timeZone: "Asia/Bangkok",
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(album.created_at))}
                    </span>
                    <span>•</span>
                    <span
                      className={
                        album.is_share_enabled ? "font-medium text-teal-700" : "text-slate-400"
                      }
                    >
                      {album.is_share_enabled ? "เปิดแชร์ลิงก์" : "ปิดแชร์ลิงก์"}
                    </span>
                    {album.line_group_id && (
                      <>
                        <span>•</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          Group: {album.line_group_id}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/albums/${album.id}`}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    จัดการรูป ({album.mediaCount})
                  </Link>

                  {album.share_token && album.is_share_enabled && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCopyLink(album)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {copiedId === album.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-teal-700" />
                            คัดลอกแล้ว
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            คัดลอกลิงก์
                          </>
                        )}
                      </button>
                      <Link
                        href={`/album/${album.share_token}`}
                        target="_blank"
                        aria-label="เปิดลิงก์แชร์"
                        className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={busyId === album.id}
                    onClick={() => handleRegenerateLink(album.id)}
                    title="สร้างลิงก์แชร์ใหม่ (ลิงก์เดิมจะใช้งานไม่ได้)"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    รีเซ็ตลิงก์
                  </button>

                  <button
                    type="button"
                    disabled={busyId === album.id}
                    onClick={() => handleToggleShare(album)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <Link2Off className="h-3.5 w-3.5" />
                    {album.is_share_enabled ? "ปิดแชร์" : "เปิดแชร์"}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === album.id}
                    onClick={() => handleDeleteAlbum(album.id)}
                    aria-label="ลบอัลบั้ม"
                    className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
