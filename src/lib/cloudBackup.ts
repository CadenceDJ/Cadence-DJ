/**
 * Cloud Backup API client.
 *
 * Talks to the cadencedj.com backup endpoints.
 * All requests are authenticated via the user's access token.
 */
import { API_BASE } from "../config";
import { getAccessToken } from "../auth/authClient";

// ── Types ──────────────────────────────────────────────────────

export interface CloudQuota {
  backupCount: number;
  usedBytes: number;
  maxBackups: number;
  maxBytes: number;
}

export interface CloudBackup {
  id: string;
  createdAt: string;
  sizeBytes: number;
  sources: string[];
  status: string;
}

export interface PresignResponse {
  ok: boolean;
  backupId: string;
  uploadUrl: string;
  r2Key: string;
  expiresIn: number;
}

// ── Helpers ────────────────────────────────────────────────────

async function authFetch(path: string, opts: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  if (!token) throw new Error("Not signed in");

  return fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(opts.headers || {}),
    },
  });
}

// ── API calls ──────────────────────────────────────────────────

/** Get cloud backup quota for the current user. */
export async function getCloudQuota(): Promise<CloudQuota> {
  const res = await authFetch("/backup/quota");
  if (res.status === 403) throw new Error("Plan does not include cloud backup");
  if (!res.ok) throw new Error(`Quota check failed (${res.status})`);
  return res.json();
}

/** List all cloud backups. */
export async function listCloudBackups(): Promise<CloudBackup[]> {
  const res = await authFetch("/backup/list");
  if (res.status === 403) throw new Error("Plan does not include cloud backup");
  if (!res.ok) throw new Error(`List failed (${res.status})`);
  const data = await res.json();
  return data.backups ?? [];
}

/** Request a presigned upload URL. */
export async function requestPresignedUpload(
  sizeBytes: number,
  sources: string[],
  localCreatedAt?: string
): Promise<PresignResponse> {
  const res = await authFetch("/backup/presign", {
    method: "POST",
    body: JSON.stringify({ sizeBytes, sources, localCreatedAt }),
  });
  if (res.status === 403) throw new Error("Plan does not include cloud backup");
  if (res.status === 409) {
    const data = await res.json();
    throw new Error(data.error || "Storage quota exceeded");
  }
  if (!res.ok) throw new Error(`Presign failed (${res.status})`);
  const data = await res.json();
  if (import.meta.env.DEV) console.log("[cloud-backup] presign response:", JSON.stringify({ ...data, uploadUrl: data.uploadUrl?.substring(0, 80) + "…" }));
  return data;
}

/** Upload a file to the presigned URL (via Rust — no UI freeze). */
export async function uploadToPresignedUrl(
  filePath: string,
  uploadUrl: string
): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("upload_file_to_url", { filePath, uploadUrl });
}

/** Mark a backup as complete after successful upload. */
export async function confirmUpload(backupId: string): Promise<void> {
  const res = await authFetch(`/backup/${backupId}/complete`, { method: "POST" });
  if (!res.ok) throw new Error(`Confirm failed (${res.status})`);
}

/** Get a presigned download URL for a backup. */
export async function getDownloadUrl(backupId: string): Promise<string> {
  const res = await authFetch(`/backup/${backupId}/presign-download`);
  if (!res.ok) throw new Error(`Download URL failed (${res.status})`);
  const data = await res.json();
  return data.downloadUrl;
}

/** Delete a cloud backup. */
export async function deleteCloudBackup(backupId: string): Promise<void> {
  const res = await authFetch(`/backup/${backupId}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Delete failed (${res.status})`);
}

// ── Full upload flow ───────────────────────────────────────────

/**
 * Upload a local backup to the cloud.
 * 1. Zip the backup directory (via Rust)
 * 2. Request presigned upload URL
 * 3. Upload the zip to R2
 * 4. Confirm the upload
 *
 * Returns the cloud backup ID.
 */
export async function uploadLocalBackup(
  zipPath: string,
  sizeBytes: number,
  sources: string[],
  onProgress?: (stage: string) => void,
  localCreatedAt?: string
): Promise<string> {
  onProgress?.("Requesting upload URL…");
  const presign = await requestPresignedUpload(sizeBytes, sources, localCreatedAt);

  onProgress?.("Uploading to cloud…");
  await uploadToPresignedUrl(zipPath, presign.uploadUrl);

  onProgress?.("Confirming…");
  await confirmUpload(presign.backupId);

  // Clean up the temporary zip
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("delete_temp_file", { path: zipPath });
  } catch { /* best-effort */ }

  return presign.backupId;
}
