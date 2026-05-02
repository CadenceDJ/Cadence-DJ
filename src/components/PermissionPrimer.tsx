import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  allGranted,
  scopeLabel,
  type ScopeStatus,
} from "./permissionPrimerLogic";

interface Props {
  onComplete: (allGranted: boolean) => void;
}

export function PermissionPrimer({ onComplete }: Props) {
  const [statuses, setStatuses] = useState<ScopeStatus[] | null>(null);
  const [running, setRunning] = useState(false);

  async function handleGrant() {
    setRunning(true);
    try {
      const result = await invoke<ScopeStatus[]>("prime_filesystem_access");
      setStatuses(result);
      onComplete(allGranted(result));
    } catch {
      setStatuses([]);
      onComplete(false);
    } finally {
      setRunning(false);
    }
  }

  if (statuses === null) {
    return (
      <div className="permission-primer">
        <h2>Grant access to your music folders</h2>
        <p>
          Cadence needs to read your music folders to find missing files, scan
          your library, and surface health issues. macOS will ask permission
          once per location — four dialogs may stack; click through each.
        </p>
        <button onClick={handleGrant} disabled={running}>
          {running ? "Requesting..." : "Grant access"}
        </button>
      </div>
    );
  }

  return (
    <div className="permission-primer">
      <h2>Permission status</h2>
      <ul>
        {statuses.map((s) => (
          <li key={s.scope}>
            <span aria-hidden>{s.granted ? "✓" : "✗"}</span>{" "}
            {scopeLabel(s.scope)}: {s.granted ? "Granted" : "Denied"}
          </li>
        ))}
      </ul>
      {statuses.some((s) => !s.granted) && (
        <p>
          You can change these anytime in System Settings → Privacy & Security
          → Files and Folders.
        </p>
      )}
    </div>
  );
}
