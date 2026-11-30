import crypto from "node:crypto";
import { cookies } from "next/headers";
import { requireEnv } from "./env";

type SessionScope = "admin" | "system";

const COOKIE_NAMES: Record<SessionScope, string> = {
  admin: "family_gallery_admin",
  system: "family_gallery_system",
};

const SESSION_TTL_MS: Record<SessionScope, number> = {
  admin: 1000 * 60 * 60 * 24 * 7, // 7 days
  system: 1000 * 60 * 60 * 2, // 2 hours
};

function getEncryptionKey(): Buffer {
  const secret = requireEnv("APP_ENCRYPTION_KEY");
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Invalid encrypted payload format");
  }
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const data = Buffer.from(dataB64, "base64url");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function generateShareToken(): string {
  return crypto.randomBytes(18).toString("base64url");
}

function timingSafeMatch(input: string, expected: string): boolean {
  const a = Buffer.from(input, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyAdminPin(pin: string): boolean {
  return timingSafeMatch(pin.trim(), requireEnv("ADMIN_PIN"));
}

export function verifySystemAdminPin(pin: string): boolean {
  const expected = (process.env.SYSTEM_ADMIN_PIN || "112233").trim();
  return timingSafeMatch(pin.trim(), expected);
}

function signScopedToken(scope: SessionScope, expiresAt: number): string {
  const key = getEncryptionKey();
  const payload = `${scope}.${expiresAt}`;
  const sig = crypto.createHmac("sha256", key).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyScopedToken(scope: SessionScope, token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== scope) return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;

  return timingSafeMatch(token, signScopedToken(scope, expiresAt));
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  return verifyScopedToken("admin", cookieStore.get(COOKIE_NAMES.admin)?.value);
}

export async function isSystemAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  return (
    verifyScopedToken("admin", cookieStore.get(COOKIE_NAMES.admin)?.value) &&
    verifyScopedToken("system", cookieStore.get(COOKIE_NAMES.system)?.value)
  );
}

export function createSessionCookie(scope: SessionScope) {
  const ttl = SESSION_TTL_MS[scope];
  const expiresAt = Date.now() + ttl;
  return {
    name: COOKIE_NAMES[scope],
    value: signScopedToken(scope, expiresAt),
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(ttl / 1000),
    },
  };
}

export function clearSessionCookie(scope: SessionScope) {
  return {
    name: COOKIE_NAMES[scope],
    value: "",
    options: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    },
  };
}

export const createAdminSessionCookie = () => createSessionCookie("admin");
export const clearAdminSessionCookie = () => clearSessionCookie("admin");
