import { Readable } from "node:stream";
import type { webhook } from "@line/bot-sdk";
import { NextResponse } from "next/server";
import { getOrCreateActiveAlbumForGroup, insertMediaItem } from "@/lib/album-service";
import { getAllowedLineGroupIds, getAppUrl } from "@/lib/env";
import {
  ensureDocumentDateFolder,
  renameDriveFileOrFolder,
  uploadStreamToDrive,
} from "@/lib/google-drive";
import {
  getLineClients,
  getLineContentStream,
  replyNewAlbumMessage,
  verifyLineSignature,
} from "@/lib/line";
import { detectPaymentSlip } from "@/lib/media-filter";
import { getSupabaseAdmin } from "@/lib/supabase";

const ALLOWED_DOC_EXTENSIONS = new Set([".pdf", ".xls", ".xlsx", ".xlsm", ".csv"]);

function isAllowedDocumentFile(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  for (const ext of ALLOWED_DOC_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

function getBangkokDateFolderName(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export const maxDuration = 60;

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-line-signature");

  if (!verifyLineSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let body: { events?: webhook.Event[] };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const events = body.events || [];
  const allowedGroups = getAllowedLineGroupIds();

  for (const event of events) {
    if (event.type !== "message" || event.source?.type !== "group") {
      continue;
    }

    const groupId = event.source.groupId;
    if (!allowedGroups.has(groupId)) {
      console.warn(
        `[LINE Webhook] Ignored message from non-whitelisted groupId: ${groupId}. Add it to ALLOWED_LINE_GROUP_IDS to enable.`
      );
      continue;
    }

    const msg = event.message;

    // Optional command: `#ชื่อ ชื่ออัลบั้มใหม่` or `#rename ชื่ออัลบั้มใหม่`
    if (msg.type === "text") {
      const match = msg.text.trim().match(/^#(?:ชื่อ|rename)\s+(.+)$/i);
      if (match) {
        const newTitle = match[1].trim();
        try {
          const supabase = getSupabaseAdmin();
          const { data: latestAlbum } = await supabase
            .from("albums")
            .select("id, drive_folder_id")
            .eq("line_group_id", groupId)
            .order("last_activity_at", { ascending: false })
            .limit(1)
            .single();

          if (latestAlbum) {
            await supabase
              .from("albums")
              .update({ title: newTitle })
              .eq("id", latestAlbum.id);
            if (latestAlbum.drive_folder_id) {
              await renameDriveFileOrFolder(latestAlbum.drive_folder_id, newTitle);
            }
            if (event.replyToken) {
              const { messaging } = getLineClients();
              await messaging.replyMessage({
                replyToken: event.replyToken,
                messages: [
                  { type: "text", text: `✏️ เปลี่ยนชื่ออัลบั้มล่าสุดเป็น "${newTitle}" แล้ว` },
                ],
              });
            }
          }
        } catch (err) {
          console.error("[LINE Webhook] Error renaming album:", err);
        }
      }
      continue;
    }

    // Silent upload for PDF / Excel files into `ไฟล์เอกสาร/<YYYY-MM-DD>/` (no reply popup)
    if (msg.type === "file") {
      if (isAllowedDocumentFile(msg.fileName)) {
        try {
          const dateFolder = getBangkokDateFolderName();
          const [folderId, { stream, mimeType }] = await Promise.all([
            ensureDocumentDateFolder(dateFolder),
            getLineContentStream(msg.id),
          ]);
          await uploadStreamToDrive({
            folderId,
            fileName: msg.fileName,
            mimeType,
            body: stream,
          });
          console.info(
            `[LINE Webhook] Saved document "${msg.fileName}" to ไฟล์เอกสาร/${dateFolder}`
          );
        } catch (err) {
          console.error("[LINE Webhook] Error saving document:", err);
        }
      }
      continue;
    }

    if (msg.type !== "image" && msg.type !== "video") {
      continue;
    }

    try {
      const { stream, mimeType, extension } = await getLineContentStream(msg.id);
      let uploadBody: Readable = stream;

      if (msg.type === "image") {
        const buffer = await streamToBuffer(stream);
        const filterResult = await detectPaymentSlip(buffer, mimeType);
        if (filterResult.isSlip) {
          console.info(
            `[LINE Webhook] Skipped payment slip (${filterResult.reason}) for message ${msg.id}`
          );
          continue;
        }
        uploadBody = Readable.from(buffer);
      }

      const album = await getOrCreateActiveAlbumForGroup(groupId);
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const fileName = `${msg.type}_${timestamp}_${msg.id.slice(-6)}.${extension}`;

      const uploaded = await uploadStreamToDrive({
        folderId: album.driveFolderId,
        fileName,
        mimeType,
        body: uploadBody,
      });

      await insertMediaItem({
        albumId: album.id,
        driveFileId: uploaded.id,
        fileName,
        mediaType: msg.type,
        mimeType,
        sizeBytes: uploaded.sizeBytes,
        lineMessageId: msg.id,
        uploadedBy: event.source.userId || "line-group",
      });

      if (album.isNew && event.replyToken) {
        const shareUrl = `${getAppUrl()}/album/${album.shareToken}`;
        await replyNewAlbumMessage({
          replyToken: event.replyToken,
          albumTitle: album.title,
          shareUrl,
        });
      }
    } catch (err) {
      console.error("[LINE Webhook] Error processing media event:", err);
    }
  }

  return NextResponse.json({ ok: true });
}
