export interface ScopeStatus {
  scope: "music" | "downloads" | "desktop" | "volumes";
  granted: boolean;
  error: string | null;
}

const SCOPE_LABELS: Record<ScopeStatus["scope"], string> = {
  music: "Music folder",
  downloads: "Downloads folder",
  desktop: "Desktop folder",
  volumes: "Connected drives",
};

export function scopeLabel(scope: ScopeStatus["scope"]): string {
  return SCOPE_LABELS[scope];
}

export function allGranted(statuses: ScopeStatus[]): boolean {
  if (statuses.length === 0) return false;
  return statuses.every((s) => s.granted);
}
