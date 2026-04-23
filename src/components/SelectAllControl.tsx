/**
 * SelectAllControl — Flow Slice 1B reusable primitive.
 *
 * Indeterminate-aware checkbox + ⌘A keyboard binding for multi-select
 * surfaces. Designed to live anywhere the consumer needs select-all (Health
 * drilldowns first; Backups, Library, Sync next as those surfaces adopt it).
 *
 * Behavior:
 * - 0 selected            → unchecked, label "Select all visible"
 * - all visible selected  → checked,   label "All N visible selected"
 * - partial               → indeterminate, label "X of N visible selected"
 *
 * Keyboard:
 * - ⌘A / Ctrl+A toggles select-all ↔ clear, scoped to the nearest ancestor
 *   marked with `data-multiselect-scope`. The shortcut is suppressed when
 *   focus is inside an editable element (input, textarea, contenteditable)
 *   so native ⌘A in search fields keeps working.
 */
import { useEffect, useRef } from "react";

interface Props {
  total: number;
  selectedCount: number;
  onSelectAll: () => void;
  onClear: () => void;
  enableKeyboard?: boolean;
  label?: string;
  className?: string;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export default function SelectAllControl({
  total,
  selectedCount,
  onSelectAll,
  onClear,
  enableKeyboard = true,
  label,
  className,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLSpanElement>(null);

  const allSelected = total > 0 && selectedCount === total;
  const partial = selectedCount > 0 && selectedCount < total;

  const ariaState: "true" | "false" | "mixed" = allSelected ? "true" : partial ? "mixed" : "false";
  const stateLabel = (() => {
    if (total === 0) return label ?? "Select all visible";
    if (allSelected) return `All ${total} visible selected`;
    if (partial) return `${selectedCount} of ${total} visible selected, click to clear`;
    return label ?? `Select all ${total} visible`;
  })();

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = partial;
    }
  }, [partial]);

  useEffect(() => {
    if (!enableKeyboard) return;
    const handler = (e: KeyboardEvent) => {
      const isCmdA = (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a";
      if (!isCmdA) return;
      if (isEditableTarget(e.target)) return;
      // Scope: only act if the focused element (or document.activeElement) is
      // inside the same multi-select scope as this control.
      const wrapper = wrapperRef.current;
      if (!wrapper) return;
      const scope = wrapper.closest<HTMLElement>("[data-multiselect-scope]");
      if (!scope) return;
      const active = document.activeElement;
      if (active && active !== document.body && !scope.contains(active)) return;
      e.preventDefault();
      if (allSelected) onClear();
      else onSelectAll();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [enableKeyboard, allSelected, onSelectAll, onClear]);

  const handleChange = () => {
    if (allSelected) onClear();
    else onSelectAll();
  };

  return (
    <span ref={wrapperRef} className={className}>
      <input
        ref={inputRef}
        type="checkbox"
        checked={allSelected}
        onChange={handleChange}
        disabled={total === 0}
        aria-checked={ariaState}
        aria-label={stateLabel}
        title={stateLabel}
      />
    </span>
  );
}
