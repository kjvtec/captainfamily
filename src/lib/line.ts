import { Readable } from "node:stream";
import { messagingApi, validateSignature } from "@line/bot-sdk";
import { requireEnv } from "./env";

export function verifyLineSignature(rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  const channelSecret = requireEnv("LINE_CHANNEL_SECRET");
  return validateSignature(rawBody, channelSecret, signature);
}

export function getLineClients() {
  const channelAccessToken = requireEnv("LINE_CHANNEL_ACCESS_TOKEN");
  return {
    messaging: new messagingApi.MessagingApiClient({ channelAccessToken }),
    blob: new messagingApi.MessagingApiBlobClient({ channelAccessToken }),
  };
}

export async function getLineContentStream(messageId: string): Promise<{
  stream: Readable;
  mimeType: string;
  extension: string;
}> {
  const channelAccessToken = requireEnv("LINE_CHANNEL_ACCESS_TOKEN");
  const res = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(messageId)}/content`, {
    headers: {
      Authorization: `Bearer ${channelAccessToken}`,
    },
  });

  if (!res.ok || !res.body) {
    throw new Error(`Failed to fetch LINE media ${messageId}: HTTP ${res.status}`);
  }

  const mimeType = res.headers.get("content-type") || "application/octet-stream";
  const extension = mimeTypeToExtension(mimeType);
  // Convert Web ReadableStream to Node Readable for googleapis
  const stream = Readable.fromWeb(res.body as unknown as import("node:stream/web").ReadableStream);

  return { stream, mimeType, extension };
}

function mimeTypeToExtension(mimeType: string): string {
  const clean = mimeType.split(";")[0].trim().toLowerCase();
  switch (clean) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/gif":
      return "gif";
    case "image/webp":
      return "webp";
    case "image/heic":
      return "heic";
    case "video/mp4":
      return "mp4";
    case "video/quicktime":
      return "mov";
    default:
      return clean.includes("video") ? "mp4" : "jpg";
  }
}

export async function replyNewAlbumMessage(params: {
  replyToken: string;
  albumTitle: string;
  shareUrl: string;
  headerText?: string;
}) {
  const { messaging } = getLineClients();
  await messaging.replyMessage({
    replyToken: params.replyToken,
    messages: [
      {
        type: "flex",
        altText: `${params.albumTitle} (${params.shareUrl})`,
        contents: {
          type: "bubble",
          size: "kilo",
          body: {
            type: "box",
            layout: "vertical",
            spacing: "sm",
            contents: [
              {
                type: "text",
                text: params.headerText || "📸 บันทึกลง Google Drive แล้ว",
                weight: "bold",
                size: "sm",
                color: "#0F766E",
              },
              {
                type: "text",
                text: params.albumTitle,
                weight: "bold",
                size: "md",
                wrap: true,
              },
              {
                type: "text",
                text: "รูปและวิดีโอทั้งหมดที่ส่งในวันนี้จะรวมอยู่ในอัลบั้มเดียวกันอัตโนมัติ",
                size: "xs",
                color: "#64748B",
                wrap: true,
              },
            ],
          },
          footer: {
            type: "box",
            layout: "vertical",
            contents: [
              {
                type: "button",
                style: "primary",
                color: "#0F766E",
                action: {
                  type: "uri",
                  label: "เปิดดูอัลบั้ม",
                  uri: params.shareUrl,
                },
              },
            ],
          },
        },
      },
    ],
  });
}
