"use client";

import { useState, useCallback } from "react";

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
    <div className={`flex flex-col ${className}`}>
      {items.map((item, i) => {
        const isOpen = openIndex === i;
        const isLast = i === items.length - 1;

        return (
          <div
            key={i}
            className={isLast && !isOpen ? "" : "border-b border-border-default"}
          >
            <button
              type="button"
              onClick={() => toggle(i)}
              aria-expanded={isOpen}
              aria-controls={`faq-answer-${i}`}
              className="
                flex w-full cursor-pointer items-center justify-between
                gap-4 py-5 text-left
                text-text-1 font-medium
                transition-colors hover:text-accent-pink
              "
            >
              <span className="text-[13px] sm:text-sm">{item.q}</span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="shrink-0 text-text-3 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
                style={{ transform: isOpen ? "rotate(180deg)" : "rotate(0deg)" }}
                aria-hidden="true"
              >
                <path d="M4 6l4 4 4-4" />
              </svg>
            </button>

            <div
              id={`faq-answer-${i}`}
              role="region"
              className="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
              style={{
                gridTemplateRows: isOpen ? "1fr" : "0fr",
              }}
            >
              <div className="overflow-hidden">
                <p className="pb-5 text-[13px] leading-relaxed text-text-2">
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
