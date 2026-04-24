/**
 * heroState — tiny cross-panel observable for "currently in a hero moment."
 *
 * Used by AppShell to suppress the feedback nudge banner (and similar noise)
 * while a panel is rendering a success/finale surface — Sync Done, Duplicates
 * done, Quality Coach walkthrough finale, Health Overview "Looking Good."
 *
 * Each caller uses a unique id so overlapping hero states (e.g. a panel with
 * two hero sub-views) compose correctly. Always pair setHeroActive in a
 * useEffect cleanup so unmount/route change cannot strand a stuck-true flag.
 */
import { useEffect, useState } from "react";

type Listener = () => void;

const flags = new Map<string, boolean>();
const listeners = new Set<Listener>();

function isAnyActive(): boolean {
  for (const v of flags.values()) if (v) return true;
  return false;
}

export function setHeroActive(id: string, active: boolean): void {
  const prev = flags.get(id) ?? false;
  if (prev === active) return;
  const wasAnyActive = isAnyActive();
  if (active) flags.set(id, true);
  else flags.delete(id);
  const nowAnyActive = isAnyActive();
  if (wasAnyActive !== nowAnyActive) {
    listeners.forEach(l => l());
  }
}

export function useHeroActive(): boolean {
  const [value, setValue] = useState(isAnyActive);
  useEffect(() => {
    const l = () => setValue(isAnyActive());
    listeners.add(l);
    setValue(isAnyActive());
    return () => {
      listeners.delete(l);
    };
  }, []);
  return value;
}
