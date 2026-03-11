/**
 * Offline detection — monitors navigator.onLine and provides
 * a reactive hook for components that need to adapt.
 */
import { useState, useEffect } from "react";

/** React hook: returns true when the app is offline. */
export function useOffline(): boolean {
  const [offline, setOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  return offline;
}
