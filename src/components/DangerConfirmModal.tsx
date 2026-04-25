/**
 * DangerConfirmModal — destructive-action confirm primitive.
 *
 * Trust-contract shell extracted from BackupsCleanupModal so future
 * destructive surfaces share the same defaults instead of each
 * reimplementing the focus-on-Cancel / Esc-cancel / backdrop-cancel /
 * Enter-only-when-typed-confirm-satisfied contract. The body of the
 * dialog is opaque to the primitive (children); the host renders
 * per-action content (grouped lists, summaries, etc.).
 *
 * Trust-contract pinned by code:
 *   - Default focus on the Cancel button after open (via rAF after mount).
 *   - Esc routes to onCancel only, never onConfirm.
 *   - Backdrop click routes to onCancel only.
 *   - Enter inside the typed-confirm input commits only when the typed
 *     phrase is satisfied AND the destructive button is enabled.
 *   - Cancel disables while `busy=true`; modal stays mounted so the
 *     user sees the in-flight state instead of a torn UI.
 *   - Typed-confirm auto-mounts when totalActionable > typedConfirmThreshold.
 */
import { useEffect, useRef, useState } from "react";
import "./DangerConfirmModal.css";

export const DEFAULT_TYPED_CONFIRM_PHRASE = "DELETE";
export const DEFAULT_TYPED_CONFIRM_THRESHOLD = 10;

interface DangerConfirmModalProps {
  open: boolean;
  title: string;
  /** Optional sub-line under the title. Renders as <p> with prose styling. */
  sub?: React.ReactNode;
  /** Body content — host renders per-action detail (grouped list, etc.). */
  children: React.ReactNode;
  /** Total count of actionable items. Drives whether typed-confirm mounts
   *  (when > typedConfirmThreshold) and whether the destructive button
   *  enables (host can additionally constrain via the disabled prop). */
  totalActionable: number;
  /** Label for the destructive action button. Caller composes the count
   *  + size into this string ("Remove 12 (4.2 GB)"). */
  destructiveLabel: string;
  /** Whether the destructive call is in flight. Modal stays mounted; the
   *  destructive button shows "Removing…" and Cancel disables. */
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** Optional override for the typed-confirm phrase. Default "DELETE". */
  typedConfirmPhrase?: string;
  /** Optional override for the threshold above which typed-confirm
   *  auto-mounts. Default 10 (audit convention for destructive ops). */
  typedConfirmThreshold?: number;
}

/** Pure helper — does this action count require a typed-confirm? */
export function requiresTypedConfirm(
  totalActionable: number,
  threshold: number = DEFAULT_TYPED_CONFIRM_THRESHOLD,
): boolean {
  return totalActionable > threshold;
}

/** Pure helper — does the typed input satisfy the required phrase?
 *  Trim-tolerant; case-sensitive (matches the audit convention). */
export function typedConfirmSatisfied(
  input: string,
  phrase: string = DEFAULT_TYPED_CONFIRM_PHRASE,
): boolean {
  return input.trim() === phrase;
}

export default function DangerConfirmModal({
  open,
  title,
  sub,
  children,
  totalActionable,
  destructiveLabel,
  busy,
  onCancel,
  onConfirm,
  typedConfirmPhrase = DEFAULT_TYPED_CONFIRM_PHRASE,
  typedConfirmThreshold = DEFAULT_TYPED_CONFIRM_THRESHOLD,
}: DangerConfirmModalProps) {
  const [confirmText, setConfirmText] = useState("");
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  // Reset typed-confirm input on every open. Stale input from a prior
  // open must not pre-arm the destructive button when the user reopens
  // the modal with a different action set.
  useEffect(() => {
    if (open) {
      setConfirmText("");
      // Default focus on Cancel — destructive-confirm discipline.
      // requestAnimationFrame ensures the button is mounted before we
      // attempt to focus.
      requestAnimationFrame(() => {
        cancelBtnRef.current?.focus();
      });
    }
  }, [open]);

  // Esc → Cancel. Document-level so the user doesn't have to tab into
  // the modal first. Skipped when busy so an accidental Esc during a
  // destructive write can't tear the UI.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const showsTypedConfirm = requiresTypedConfirm(totalActionable, typedConfirmThreshold);
  const typedSatisfied = !showsTypedConfirm || typedConfirmSatisfied(confirmText, typedConfirmPhrase);
  const canConfirm = !busy && totalActionable > 0 && typedSatisfied;

  return (
    <div className="dcm-overlay" role="presentation">
      {/* Backdrop is a separate layer so its click handler can't bubble
          through the dialog and re-trigger Cancel via document-level
          handlers. */}
      <div
        className="dcm-backdrop"
        onClick={() => { if (!busy) onCancel(); }}
        aria-hidden="true"
      />
      <div
        className="dcm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dcm-title"
        aria-describedby={sub ? "dcm-sub" : undefined}
      >
        <header className="dcm-header">
          <h2 id="dcm-title" className="dcm-title">{title}</h2>
          {sub && (
            <p id="dcm-sub" className="dcm-sub">{sub}</p>
          )}
        </header>

        <div className="dcm-body">
          {children}
        </div>

        {showsTypedConfirm && (
          <div className="dcm-typed">
            <label htmlFor="dcm-confirm-input" className="dcm-typed-label">
              Type <strong>{typedConfirmPhrase}</strong> to confirm
            </label>
            <input
              id="dcm-confirm-input"
              type="text"
              className="dcm-typed-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              onKeyDown={(e) => {
                // Enter inside the typed-confirm input commits ONLY when
                // the typed phrase is already correct AND the destructive
                // button is enabled. This protects an in-flight keystroke
                // from nuking the action set while the user is mid-type.
                if (e.key === "Enter" && canConfirm) {
                  e.preventDefault();
                  onConfirm();
                }
              }}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              placeholder={typedConfirmPhrase}
            />
          </div>
        )}

        <footer className="dcm-footer">
          <button
            ref={cancelBtnRef}
            type="button"
            className="dcm-btn dcm-btn--cancel"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="dcm-btn dcm-btn--danger"
            onClick={onConfirm}
            disabled={!canConfirm}
          >
            {busy ? "Working…" : destructiveLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
