"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/account", label: "Overview" },
  { href: "/account/devices", label: "Devices" },
];

export default function AccountNav() {
  const pathname = usePathname();

  return (
    <nav className="mb-8 flex justify-center">
      <div className="inline-flex gap-1 rounded-full border border-[var(--border-glass)] bg-[var(--bg-glass)] p-1">
        {links.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`
                rounded-full px-5 py-1.5 text-xs font-medium transition-colors
                ${active
                  ? "bg-gradient-to-r from-accent-orange/20 to-accent-pink/20 text-[var(--text-1)]"
                  : "text-[var(--text-3)] hover:text-[var(--text-1)]"
                }
              `}
            >
              {link.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
