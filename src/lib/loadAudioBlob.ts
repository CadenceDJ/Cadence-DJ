/**
 * Load audio file bytes via Rust and create a blob URL for reliable playback.
 * Tauri 2's convertFileSrc doesn't work for audio — this is the correct approach.
 */
import { invoke } from "@tauri-apps/api/core";

const MIME_MAP: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac",
  flac: "audio/flac", wav: "audio/wav", aiff: "audio/aiff",
  ogg: "audio/ogg", opus: "audio/opus",
};

/**
 * Read audio file via Rust, return a blob URL suitable for HTMLAudioElement.src.
 * Caller is responsible for calling URL.revokeObjectURL() when done.
 */
export async function loadAudioBlob(filePath: string): Promise<string> {
  const bytes = await invoke<number[]>("get_audio_data", { filePath });
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  const mime = MIME_MAP[ext] || "audio/mpeg";
  const blob = new Blob([new Uint8Array(bytes)], { type: mime });
  return URL.createObjectURL(blob);
}
