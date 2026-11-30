"use client";

import { useCallback, useRef, useState } from "react";
import { Film, ImagePlus } from "lucide-react";
import MediaLightbox from "./MediaLightbox";

export interface GalleryMediaItem {
  id: string;
  file_name: string;
  media_type: "image" | "video";
  mime_type: string;
  size_bytes: number | null;
  created_at: string;
}

interface AlbumOption {
  id: string;
  title: string;
}

interface MediaGalleryProps {
  albumId: string;
  initialItems: GalleryMediaItem[];
  shareToken?: string | null;
  isAdmin?: boolean;
  otherAlbums?: AlbumOption[];
}

export default function MediaGallery({
  albumId,
  initialItems,
  shareToken,
  isAdmin = false,
  otherAlbums = [],
}: MediaGalleryProps) {
  const [items, setItems] = useState<GalleryMediaItem[]>(initialItems);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const mediaUrl = useCallback(
    (id: string, extra?: string) => {
      const tokenQuery = shareToken ? `token=${encodeURIComponent(shareToken)}` : "";
      const parts = [tokenQuery, extra].filter(Boolean).join("&");
      return `/api/media/${id}${parts ? `?${parts}` : ""}`;
    },
    [shareToken]
  );

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    setStatusMessage(null);

    try {
      const formData = new FormData();
      Array.from(files).forEach((f) => formData.append("files", f));

      const res = await fetch(`/api/albums/${albumId}/upload`, {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        uploaded?: GalleryMediaItem[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "อัปโหลดไม่สำเร็จ");
      }

      if (data.uploaded && data.uploaded.length > 0) {
        setItems((prev) => [...prev, ...data.uploaded!]);
        setStatusMessage(`อัปโหลดสำเร็จ ${data.uploaded.length} ไฟล์`);
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการอัปโหลด");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDelete(mediaId: string) {
    if (!confirm("ต้องการลบไฟล์นี้ออกจากอัลบั้มและ Google Drive ใช่ไหม?")) return;
    setBusyId(mediaId);
    try {
      const res = await fetch(`/api/media/${mediaId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("ลบไฟล์ไม่สำเร็จ");
      setItems((prev) => prev.filter((item) => item.id !== mediaId));
      setSelectedIndex(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMove(mediaId: string, targetAlbumId: string) {
    if (!targetAlbumId) return;
    setBusyId(mediaId);
    try {
      const res = await fetch(`/api/media/${mediaId}/move`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetAlbumId }),
      });
      if (!res.ok) throw new Error("ย้ายไฟล์ไม่สำเร็จ");
      setItems((prev) => prev.filter((item) => item.id !== mediaId));
      setSelectedIndex(null);
      setStatusMessage("ย้ายไฟล์ไปยังอัลบั้มปลายทางแล้ว");
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-sm text-slate-600">
            สามารถอัปโหลดรูปภาพหรือวิดีโอเพิ่มเติมเข้าอัลบั้มนี้ได้โดยตรง
          </div>
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={handleUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4" />
              {uploading ? "กำลังอัปโหลด..." : "เพิ่มรูป / วิดีโอ"}
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
          {statusMessage}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-slate-500">
          ยังไม่มีรูปภาพหรือวิดีโอในอัลบั้มนี้
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedIndex(idx)}
              className="group relative aspect-square overflow-hidden rounded-xl bg-slate-200 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              {item.media_type === "image" ? (
                <img
                  src={mediaUrl(item.id, "thumb=1")}
                  alt={item.file_name}
                  decoding="async"
                  fetchPriority={idx < 2 ? "high" : undefined}
                  loading={idx >= 2 ? "lazy" : undefined}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="relative flex h-full w-full items-center justify-center bg-slate-800 text-white">
                  <img
                    src={mediaUrl(item.id, "thumb=1")}
                    alt={item.file_name}
                    decoding="async"
                    loading={idx >= 2 ? "lazy" : undefined}
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    className="absolute inset-0 h-full w-full object-cover opacity-75"
                  />
                  <div className="relative z-10 flex flex-col items-center gap-1 rounded-full bg-black/55 px-3 py-2 backdrop-blur-xs">
                    <Film className="h-6 w-6" />
                    <span className="text-[11px] font-medium">วิดีโอ</span>
                  </div>
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      <MediaLightbox
        items={items}
        selectedIndex={selectedIndex}
        onSelectIndex={setSelectedIndex}
        mediaUrl={mediaUrl}
        isAdmin={isAdmin}
        busyId={busyId}
        otherAlbums={otherAlbums}
        onDelete={handleDelete}
        onMove={handleMove}
      />
    </div>
  );
}
