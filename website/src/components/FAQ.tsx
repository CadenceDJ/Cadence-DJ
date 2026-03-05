"use client";

import { useState, useCallback } from "react";

/* ═══════════════════════════════════════════════════════
   FAQ — accessible accordion component
   Each item is a glass-styled panel with expand/collapse.
   ═══════════════════════════════════════════════════════ */

type FAQItem = { q: string; a: string };

type FAQProps = {
  items: readonly FAQItem[] | FAQItem[];
  className?: string;
};

export default function FAQ({ items, className = "" }: FAQProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggle = useCallback((i: number) => {
    setOpenIndex((prev) => (prev === i ? null : i));
  }, []);

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {items.map((item, i) => {
        const isOpen = openIndex === i;

        return (
          <div
            key={i}
            className="
              glass-panel rounded-xl
              transition-colors duration-200
              hover:border-border-glass-strong
            "
          >
            {/* ── Question button ───────────────────── */}
            <button
              type="button"
              onClick={() => toggle(i)}
              aria-expanded={isOpen}
              className="
                flex w-full cursor-pointer items-center justify-between
                gap-4 px-6 py-5 text-left
                text-text-1 font-medium
                transition-colors
              "
            >
              <span className="text-sm sm:text-base">{item.q}</span>

              {/* Plus / minus icon */}
              <span
                className="
                  flex h-6 w-6 shrink-0 items-center justify-center
                  rounded-full border border-border-glass-strong
                  text-text-3 transition-transform duration-300
                "
                style={{ transform: isOpen ? "rotate(45deg)" : "rotate(0deg)" }}
                aria-hidden="true"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                >
                  <line x1="7" y1="2" x2="7" y2="12" />
                  <line x1="2" y1="7" x2="12" y2="7" />
                </svg>
              </span>
            </button>

            {/* ── Answer panel ─────────────────────── */}
            <div
              className="grid transition-[grid-template-rows] duration-300 ease-in-out"
              style={{
                gridTemplateRows: isOpen ? "1fr" : "0fr",
              }}
            >
              <div className="overflow-hidden">
                <p className="px-6 pb-5 text-sm leading-relaxed text-text-2">
                  {item.a}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
