"use client";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import GlassCard from "@/components/GlassCard";

interface Guide {
  slug: string;
  title: string;
  description: string;
}

export default function GuideSearch({ guides }: { guides: Guide[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");

  const filtered = query.trim()
    ? guides.filter((g) => {
        const q = query.toLowerCase();
        return (
          g.title.toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q)
        );
      })
    : guides;

  function handleChange(value: string) {
    setQuery(value);
    const params = new URLSearchParams(searchParams.toString());
    if (value.trim()) {
      params.set("q", value.trim());
    } else {
      params.delete("q");
    }
    router.replace(`?${params.toString()}`, { scroll: false });
  }

  return (
    <>
      <div className="mb-8">
        <input
          type="search"
          placeholder="Search guides..."
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          className="w-full rounded-xl border border-border-default bg-bg-elevated px-4 py-3 text-[13px] text-text-1 placeholder:text-text-3 outline-none transition-colors focus:border-accent-pink"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="text-center text-text-3 py-12">
          No guides found for &ldquo;{query}&rdquo;
        </p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((guide) => (
            <Link key={guide.slug} href={`/guides/${guide.slug}`}>
              <GlassCard hover className="h-full">
                <div className="flex h-full flex-col gap-4">
                  <h3 className="text-[15px] font-semibold leading-snug text-text-1">
                    {guide.title}
                  </h3>
                  <p className="mt-auto text-[13px] leading-relaxed text-text-2">
                    {guide.description}
                  </p>
                </div>
              </GlassCard>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
