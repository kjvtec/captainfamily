"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderInput,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import type { GalleryMediaItem } from "./MediaGallery";

interface AlbumOption {
  id: string;
  title: string;
}

interface MediaLightboxProps {
  items: GalleryMediaItem[];
  selectedIndex: number | null;
  onSelectIndex: (index: number | null) => void;
  mediaUrl: (id: string, extra?: string) => string;
  isAdmin: boolean;
  busyId: string | null;
  otherAlbums: AlbumOption[];
  onDelete: (mediaId: string) => void;
  onMove: (mediaId: string, targetAlbumId: string) => void;
}

export default function MediaLightbox({
  items,
  selectedIndex,
  onSelectIndex,
  mediaUrl,
  isAdmin,
  busyId,
  otherAlbums,
  onDelete,
  onMove,
}: MediaLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [loadedIds, setLoadedIds] = useState<Record<string, boolean>>({});
  const [moveTargetId, setMoveTargetId] = useState<string>(otherAlbums[0]?.id || "");

  const selectedItem = selectedIndex !== null ? items[selectedIndex] ?? null : null;
  const isFullImageLoaded = selectedItem ? Boolean(loadedIds[selectedItem.id]) : false;

  // Sync native <dialog> modal open/close state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (selectedIndex !== null) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedIndex]);

  // Fallback light-dismiss for browsers without native `closedby="any"`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) dialog.close();
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    if (selectedIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && selectedIndex > 0) {
        onSelectIndex(selectedIndex - 1);
      } else if (e.key === "ArrowRight" && selectedIndex < items.length - 1) {
        onSelectIndex(selectedIndex + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedIndex, items.length, onSelectIndex]);

  // Preload adjacent full-res images so Next/Prev switches are instant
  useEffect(() => {
    if (selectedIndex === null) return;
    const adjacent = [items[selectedIndex + 1], items[selectedIndex - 1]];
    for (const candidate of adjacent) {
      if (candidate && candidate.media_type === "image") {
        const img = new window.Image();
        img.src = mediaUrl(candidate.id);
      }
    }
  }, [selectedIndex, items, mediaUrl]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: "any" } as Record<string, string>)}
      aria-label="ดูรูปภาพและวิดีโอเต็มจอ"
      onClose={() => onSelectIndex(null)}
      className="m-auto max-h-[92vh] w-[min(96vw,1080px)] overflow-hidden rounded-2xl bg-slate-950 p-0 text-white shadow-2xl"
    >
      {selectedItem && (
        <div className="flex max-h-[92vh] flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-100">
                {selectedItem.file_name}
              </p>
              <p className="text-xs text-slate-400">
                {(selectedIndex ?? 0) + 1} / {items.length}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={mediaUrl(selectedItem.id, "download=1")}
                download={selectedItem.file_name}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
              >
                <Download className="h-4 w-4" />
                ดาวน์โหลด
              </a>

              {isAdmin && (
                <button
                  type="button"
                  disabled={busyId === selectedItem.id}
                  onClick={() => onDelete(selectedItem.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/80 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-600 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  ลบ
                </button>
              )}

              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="ปิดหน้าต่าง"
                className="rounded-lg bg-white/10 p-1.5 text-slate-200 transition hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="relative flex min-h-[340px] flex-1 items-center justify-center bg-black p-2 sm:p-4">
            {selectedIndex !== null && selectedIndex > 0 && (
              <button
                type="button"
                onClick={() => onSelectIndex(selectedIndex - 1)}
                aria-label="รูปก่อนหน้า"
                className="absolute left-3 z-20 rounded-full bg-black/60 p-2 text-white transition hover:bg-black/80"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            {selectedItem.media_type === "image" ? (
              <div
                key={selectedItem.id}
                className="relative flex max-h-[72vh] w-full items-center justify-center"
              >
                {/* Instant cached thumbnail preview while full-res image streams */}
                {!isFullImageLoaded && (
                  <img
                    src={mediaUrl(selectedItem.id, "thumb=1")}
                    alt={selectedItem.file_name}
                    className="max-h-[72vh] w-auto max-w-full rounded-lg object-contain opacity-90"
                  />
                )}

                <img
                  src={mediaUrl(selectedItem.id)}
                  alt={selectedItem.file_name}
                  decoding="async"
                  onLoad={() =>
                    setLoadedIds((prev) =>
                      prev[selectedItem.id] ? prev : { ...prev, [selectedItem.id]: true }
                    )
                  }
                  className={`max-h-[72vh] w-auto max-w-full rounded-lg object-contain ${
                    isFullImageLoaded ? "block" : "sr-only"
                  }`}
                />

                {!isFullImageLoaded && (
                  <div className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-xs text-slate-200 backdrop-blur-xs">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    กำลังโหลดภาพคมชัด...
                  </div>
                )}
              </div>
            ) : (
              <video
                key={selectedItem.id}
                src={mediaUrl(selectedItem.id)}
                controls
                playsInline
                preload="metadata"
                className="max-h-[72vh] w-full max-w-4xl rounded-lg"
              />
            )}

            {selectedIndex !== null && selectedIndex < items.length - 1 && (
              <button
                type="button"
                onClick={() => onSelectIndex(selectedIndex + 1)}
                aria-label="รูปถัดไป"
                className="absolute right-3 z-20 rounded-full bg-black/60 p-2 text-white transition hover:bg-black/80"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>

          {isAdmin && otherAlbums.length > 0 && (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 bg-slate-900 px-4 py-3 text-xs">
              <span className="text-slate-300">ย้ายไปอัลบั้ม:</span>
              <select
                value={moveTargetId}
                onChange={(e) => setMoveTargetId(e.target.value)}
                className="rounded-lg border border-white/15 bg-slate-800 px-2.5 py-1.5 text-white"
              >
                {otherAlbums.map((alb) => (
                  <option key={alb.id} value={alb.id}>
                    {alb.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busyId === selectedItem.id}
                onClick={() => onMove(selectedItem.id, moveTargetId)}
                className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 font-medium text-white transition hover:bg-teal-500 disabled:opacity-50"
              >
                <FolderInput className="h-3.5 w-3.5" />
                ย้ายไฟล์
              </button>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
