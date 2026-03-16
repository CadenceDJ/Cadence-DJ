"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/account", label: "Overview" },
  { href: "/account/downloads", label: "Downloads" },
  { href: "/account/profile", label: "Profile" },
  { href: "/account/billing", label: "Billing" },
  { href: "/account/security", label: "Security" },
  { href: "/account/devices", label: "Devices" },
];

export default function AccountNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Account navigation">
      {/* Mobile: horizontal tab bar */}
      <div className="flex gap-1 rounded-xl border border-border-default bg-bg-surface p-1 md:hidden overflow-x-auto">
        {links.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`
                flex-1 rounded-lg px-3 py-2 text-center text-[11px] font-medium whitespace-nowrap transition-colors
                ${active
                  ? "bg-accent-pink/10 text-accent-pink"
                  : "text-text-3 hover:text-text-2"
                }
              `}
            >
              {link.label}
            </Link>
          );
        })}
      </div>

      {/* Desktop: sidebar */}
      <div className="hidden md:block sticky top-24">
        <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-4">
          Account
        </p>
        <div className="flex flex-col gap-0.5">
          {links.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`
                  relative rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150
                  ${active
                    ? "bg-accent-pink/10 text-accent-pink"
                    : "text-text-3 hover:text-text-2 hover:bg-bg-hover"
                  }
                `}
              >
                <span
                  className={`nav-indicator absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent-pink ${
                    active ? "opacity-100 scale-y-100" : "opacity-0 scale-y-0"
                  }`}
                />
                {link.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
