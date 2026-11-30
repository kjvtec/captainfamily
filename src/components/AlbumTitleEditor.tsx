"use client";

import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";

interface AlbumTitleEditorProps {
  albumId: string;
  initialTitle: string;
}

export default function AlbumTitleEditor({
  albumId,
  initialTitle,
}: AlbumTitleEditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [draft, setDraft] = useState(initialTitle);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || trimmed === title) {
      setEditing(false);
      setDraft(title);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/albums/${albumId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      const data = (await res.json()) as { album?: { title: string }; error?: string };
      if (!res.ok || !data.album) {
        throw new Error(data.error || "เปลี่ยนชื่ออัลบั้มไม่สำเร็จ");
      }
      setTitle(data.album.title);
      setDraft(data.album.title);
      setEditing(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          autoFocus
          className="rounded-lg border border-slate-300 px-3 py-1 text-base font-semibold text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" />
          {saving ? "กำลังบันทึก..." : "บันทึก"}
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(title);
            setEditing(false);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          <X className="h-3.5 w-3.5" />
          ยกเลิก
        </button>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <h1 className="text-lg font-bold text-slate-900">{title}</h1>
      <button
        type="button"
        onClick={() => {
          setDraft(title);
          setEditing(true);
        }}
        title="แก้ไขชื่ออัลบั้ม"
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
      >
        <Pencil className="h-3 w-3" />
        แก้ไขชื่อ
      </button>
    </div>
  );
}
