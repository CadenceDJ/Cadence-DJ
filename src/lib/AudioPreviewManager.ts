/**
 * AudioPreviewManager — Singleton that manages exactly ONE audio preview at a time.
 *
 * - 300ms debounce: hover must last 300ms before audio starts
 * - Safe stop: waits for pending play() promise before pausing
 * - Uses Rust get_audio_data → blob URL for reliable Tauri 2 playback
 * - Global singleton — no orphaned Audio elements
 */
import { loadAudioBlob } from "./loadAudioBlob";

class AudioPreviewManager {
  private static instance: AudioPreviewManager;
  private audio: HTMLAudioElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private playPromise: Promise<void> | null = null;
  private currentPath: string = "";
  private blobUrl: string = "";

  static getInstance(): AudioPreviewManager {
    if (!AudioPreviewManager.instance) {
      AudioPreviewManager.instance = new AudioPreviewManager();
    }
    return AudioPreviewManager.instance;
  }

  play(filePath: string) {
    if (!filePath || this.currentPath === filePath) return;
    this.stop(); // kill any existing preview

    this.timer = setTimeout(async () => {
      this.timer = null;
      try {
        const blobUrl = await loadAudioBlob(filePath);
        // Check if we were stopped while loading
        if (this.currentPath !== filePath) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        this.blobUrl = blobUrl;
        const audio = new Audio(blobUrl);
        audio.volume = 0.35;
        // Start at 30% for the interesting part
        audio.addEventListener("loadedmetadata", () => {
          audio.currentTime = audio.duration * 0.3;
        }, { once: true });
        audio.onerror = () => this.cleanup();
        audio.onended = () => this.cleanup();

        this.audio = audio;
        this.playPromise = audio.play().catch(() => this.cleanup());

        // Auto-stop after 10 seconds
        setTimeout(() => {
          if (this.audio === audio) this.stop();
        }, 10000);
      } catch {
        this.cleanup();
      }
    }, 300); // 300ms debounce — prevents ghost audio on fast scrolling

    this.currentPath = filePath;
  }

  stop() {
    // Clear pending debounce timer
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    if (!this.audio) {
      this.currentPath = "";
      return;
    }

    const audio = this.audio;

    // If play() promise is still pending, wait for it before pausing
    if (this.playPromise) {
      this.playPromise.then(() => {
        audio.pause();
      }).catch(() => {});
      this.playPromise = null;
    } else {
      audio.pause();
    }

    this.cleanup();
  }

  private cleanup() {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = "";
      this.audio = null;
    }
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = "";
    }
    this.currentPath = "";
    this.playPromise = null;
  }

  isPlaying(): boolean {
    return this.audio !== null && !this.audio.paused;
  }

  getCurrentPath(): string {
    return this.currentPath;
  }
}

export default AudioPreviewManager;
