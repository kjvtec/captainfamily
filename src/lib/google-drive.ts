import { Readable } from "node:stream";
import { google, type drive_v3 } from "googleapis";
import { decryptSecret, encryptSecret } from "./crypto";
import { requireEnv } from "./env";
import { getSupabaseAdmin } from "./supabase";

const DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email",
];

interface CachedDriveAuth {
  drive: drive_v3.Drive;
  oauth2Client: InstanceType<typeof google.auth.OAuth2>;
  rootFolderId: string;
  cachedAt: number;
}

const AUTH_CACHE_TTL_MS = 5 * 60 * 1000;
const THUMB_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedDriveAuth: CachedDriveAuth | null = null;
const thumbnailUrlCache = new Map<string, { url: string; expiresAt: number }>();
const folderIdCache = new Map<string, string>();

export function invalidateDriveAuthCache() {
  cachedDriveAuth = null;
  folderIdCache.clear();
}

function createOAuthClient() {
  return new google.auth.OAuth2(
    requireEnv("GOOGLE_CLIENT_ID"),
    requireEnv("GOOGLE_CLIENT_SECRET"),
    requireEnv("GOOGLE_REDIRECT_URI")
  );
}

export function getGoogleAuthUrl(state: string): string {
  const oauth2Client = createOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: DRIVE_SCOPES,
    state,
  });
}

export async function handleGoogleOAuthCallback(code: string) {
  const oauth2Client = createOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);

  if (!tokens.refresh_token) {
    throw new Error(
      "Google did not return a refresh_token. Please revoke app access in Google Account permissions and reconnect."
    );
  }

  oauth2Client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
  const userInfo = await oauth2.userinfo.get();
  const email = userInfo.data.email || "unknown@gmail.com";

  const drive = google.drive({ version: "v3", auth: oauth2Client });
  const supabase = getSupabaseAdmin();

  const { data: existingSettings } = await supabase
    .from("app_settings")
    .select("drive_root_folder_id, drive_root_folder_name")
    .eq("id", 1)
    .single();

  let rootFolderId = existingSettings?.drive_root_folder_id || null;
  const rootFolderName = existingSettings?.drive_root_folder_name || "Family Line Photos";

  // Verify existing root folder if present, otherwise create a new isolated root folder
  if (rootFolderId) {
    try {
      const check = await drive.files.get({
        fileId: rootFolderId,
        fields: "id, trashed",
      });
      if (check.data.trashed) {
        rootFolderId = null;
      }
    } catch {
      rootFolderId = null;
    }
  }

  if (!rootFolderId) {
    const folder = await drive.files.create({
      requestBody: {
        name: rootFolderName,
        mimeType: "application/vnd.google-apps.folder",
      },
      fields: "id",
    });
    rootFolderId = folder.data.id || null;
  }

  if (!rootFolderId) {
    throw new Error("Failed to create root folder in Google Drive");
  }

  const refreshEnc = encryptSecret(tokens.refresh_token);

  const { error } = await supabase
    .from("app_settings")
    .upsert({
      id: 1,
      google_refresh_token_enc: refreshEnc,
      google_email: email,
      drive_root_folder_id: rootFolderId,
      drive_root_folder_name: rootFolderName,
      updated_at: new Date().toISOString(),
    });

  if (error) {
    throw new Error(`Failed to save Google Drive settings: ${error.message}`);
  }

  invalidateDriveAuthCache();
  return { email, rootFolderId, rootFolderName };
}

export async function getAuthorizedDrive(): Promise<{
  drive: drive_v3.Drive;
  oauth2Client: InstanceType<typeof google.auth.OAuth2>;
  rootFolderId: string;
}> {
  if (cachedDriveAuth && Date.now() - cachedDriveAuth.cachedAt < AUTH_CACHE_TTL_MS) {
    return cachedDriveAuth;
  }

  const supabase = getSupabaseAdmin();
  const { data: settings, error } = await supabase
    .from("app_settings")
    .select("google_refresh_token_enc, drive_root_folder_id")
    .eq("id", 1)
    .single();

  if (error || !settings?.google_refresh_token_enc || !settings?.drive_root_folder_id) {
    throw new Error("Google Drive is not connected yet. Connect it in /admin first.");
  }

  const refreshToken = decryptSecret(settings.google_refresh_token_enc);
  const oauth2Client = createOAuthClient();
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const drive = google.drive({ version: "v3", auth: oauth2Client });
  cachedDriveAuth = {
    drive,
    oauth2Client,
    rootFolderId: settings.drive_root_folder_id,
    cachedAt: Date.now(),
  };

  return cachedDriveAuth;
}

export async function createDriveAlbumFolder(title: string): Promise<string> {
  const { drive, rootFolderId } = await getAuthorizedDrive();
  const res = await drive.files.create({
    requestBody: {
      name: title,
      mimeType: "application/vnd.google-apps.folder",
      parents: [rootFolderId],
    },
    fields: "id",
  });
  if (!res.data.id) {
    throw new Error("Google Drive did not return folder ID");
  }
  return res.data.id;
}

export async function findOrCreateDriveSubfolder(
  parentId: string,
  name: string
): Promise<string> {
  const cacheKey = `${parentId}:${name}`;
  const cached = folderIdCache.get(cacheKey);
  if (cached) return cached;

  const { drive } = await getAuthorizedDrive();
  const escapedName = name.replace(/'/g, "\\'");
  const existing = await drive.files.list({
    q: `name = '${escapedName}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: "files(id)",
    pageSize: 1,
  });

  let folderId = existing.data.files?.[0]?.id;
  if (!folderId) {
    const created = await drive.files.create({
      requestBody: {
        name,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      },
      fields: "id",
    });
    folderId = created.data.id || undefined;
  }

  if (!folderId) {
    throw new Error(`Failed to create Drive subfolder: ${name}`);
  }

  folderIdCache.set(cacheKey, folderId);
  return folderId;
}

export async function ensureDocumentDateFolder(dateStr: string): Promise<string> {
  const { rootFolderId } = await getAuthorizedDrive();
  const docsRootId = await findOrCreateDriveSubfolder(rootFolderId, "ไฟล์เอกสาร");
  return findOrCreateDriveSubfolder(docsRootId, dateStr);
}

export async function renameDriveFileOrFolder(fileId: string, newName: string): Promise<void> {
  const { drive } = await getAuthorizedDrive();
  await drive.files.update({
    fileId,
    requestBody: { name: newName },
  });
}

export async function deleteDriveFileOrFolder(fileId: string): Promise<void> {
  const { drive } = await getAuthorizedDrive();
  await drive.files.delete({ fileId });
}

export async function moveDriveFile(
  fileId: string,
  fromFolderId: string,
  toFolderId: string
): Promise<void> {
  const { drive } = await getAuthorizedDrive();
  await drive.files.update({
    fileId,
    addParents: toFolderId,
    removeParents: fromFolderId,
    fields: "id, parents",
  });
}

export async function uploadStreamToDrive(params: {
  folderId: string;
  fileName: string;
  mimeType: string;
  body: Readable;
}): Promise<{ id: string; sizeBytes: number | null }> {
  const { drive } = await getAuthorizedDrive();
  const res = await drive.files.create({
    requestBody: {
      name: params.fileName,
      parents: [params.folderId],
    },
    media: {
      mimeType: params.mimeType,
      body: params.body,
    },
    fields: "id, size",
  });

  if (!res.data.id) {
    throw new Error("Google Drive upload succeeded without file ID");
  }

  const sizeBytes = res.data.size ? Number(res.data.size) : null;
  return { id: res.data.id, sizeBytes };
}

export async function fetchDriveMediaResponse(
  driveFileId: string,
  rangeHeader?: string | null
): Promise<globalThis.Response> {
  const { oauth2Client } = await getAuthorizedDrive();
  const { token } = await oauth2Client.getAccessToken();
  if (!token) {
    throw new Error("Unable to acquire Google access token");
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }

  return fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    { headers }
  );
}

export async function fetchDriveThumbnailResponse(
  driveFileId: string
): Promise<globalThis.Response | null> {
  const { drive, oauth2Client } = await getAuthorizedDrive();

  const cached = thumbnailUrlCache.get(driveFileId);
  let highResLink =
    cached && cached.expiresAt > Date.now() ? cached.url : undefined;

  if (!highResLink) {
    const meta = await drive.files.get({
      fileId: driveFileId,
      fields: "thumbnailLink",
    });

    const link = meta.data.thumbnailLink;
    if (!link) return null;

    // Request higher resolution thumbnail (s640 instead of default s220)
    highResLink = link.replace(/=s\d+$/, "=s640");
    if (thumbnailUrlCache.size > 500) {
      thumbnailUrlCache.clear();
    }
    thumbnailUrlCache.set(driveFileId, {
      url: highResLink,
      expiresAt: Date.now() + THUMB_CACHE_TTL_MS,
    });
  }

  const { token } = await oauth2Client.getAccessToken();
  if (!token) return null;

  const res = await fetch(highResLink, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    thumbnailUrlCache.delete(driveFileId);
    return null;
  }
  return res;
}
