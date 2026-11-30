import jsQR from "jsqr";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

/**
 * Matches Bank of Thailand (BOT) Mini-QR e-Slip format and PromptPay EMVCo QR payloads.
 * Regular URLs (http/https) or plain text QRs do not match.
 */
export function isThaiBankSlipOrPaymentQr(payload: string): boolean {
  const text = payload.trim();
  if (!text || /^https?:\/\//i.test(text)) {
    return false;
  }

  // BOT e-Slip Mini-QR: starts with tag 00 (length 41..59) and BOT AID 0006000001
  if (/^00\d{2}0006000001/.test(text) && /9104[0-9A-F]{4}$/i.test(text)) {
    return true;
  }

  // PromptPay / Thai QR Payment EMVCo: starts with 000201 and contains Thai AID / THB / TH
  if (
    text.startsWith("000201") &&
    (text.includes("A000000677") || (text.includes("5303764") && text.includes("5802TH"))) &&
    /6304[0-9A-F]{4}$/i.test(text)
  ) {
    return true;
  }

  return false;
}

function decodeImageToRgba(
  buffer: Buffer,
  mimeType: string
): { data: Uint8ClampedArray; width: number; height: number } | null {
  const cleanMime = mimeType.split(";")[0].trim().toLowerCase();

  try {
    if (cleanMime === "image/jpeg" || cleanMime === "image/jpg") {
      const decoded = jpeg.decode(buffer, { useTArray: true });
      return {
        data: new Uint8ClampedArray(decoded.data),
        width: decoded.width,
        height: decoded.height,
      };
    }

    if (cleanMime === "image/png") {
      const decoded = PNG.sync.read(buffer);
      return {
        data: new Uint8ClampedArray(decoded.data),
        width: decoded.width,
        height: decoded.height,
      };
    }
  } catch {
    return null;
  }

  return null;
}

async function detectSlipWithGemini(
  buffer: Buffer,
  mimeType: string
): Promise<boolean> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return false;

  try {
    const cleanMime = mimeType.split(";")[0].trim().toLowerCase() || "image/jpeg";
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType: cleanMime,
                    data: buffer.toString("base64"),
                  },
                },
                {
                  text: 'Classify this image. Is it a bank transfer slip, payment receipt, e-slip, PromptPay QR payment screen, or financial transaction screenshot? Reply JSON: {"isSlip": true} or {"isSlip": false}.',
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0,
          },
        }),
      }
    );

    if (!res.ok) return false;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return false;
    const parsed = JSON.parse(rawText) as { isSlip?: boolean };
    return parsed.isSlip === true;
  } catch {
    return false;
  }
}

export async function detectPaymentSlip(
  buffer: Buffer,
  mimeType: string
): Promise<{ isSlip: boolean; reason?: string }> {
  const rgba = decodeImageToRgba(buffer, mimeType);
  if (rgba) {
    const qr = jsQR(rgba.data, rgba.width, rgba.height, {
      inversionAttempts: "dontInvert",
    });
    if (qr?.data && isThaiBankSlipOrPaymentQr(qr.data)) {
      return { isSlip: true, reason: "thai_slip_qr" };
    }
  }

  if (await detectSlipWithGemini(buffer, mimeType)) {
    return { isSlip: true, reason: "ai_vision_slip" };
  }

  return { isSlip: false };
}
