"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sidebarLinks = [
  { label: "Dashboard", href: "/admin" },
  { label: "Users", href: "/admin/users" },
  { label: "Waitlist", href: "/admin/waitlist" },
  { label: "Marketing", href: "/admin/marketing" },
  { label: "Beta", href: "/admin/beta" },
  { label: "Backups", href: "/admin/backups" },
  { label: "Referrals", href: "/admin/referrals" },
  { label: "Downloads", href: "/admin/downloads" },
  { label: "Activity", href: "/admin/activity" },
  { label: "Webhooks", href: "/admin/webhooks" },
] as const;

export default function AdminNav({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  function isActive(href: string) {
    if (href === "/admin") return pathname === "/admin";
    return pathname.startsWith(href);
  }

  return (
    <>
      {/* Mobile horizontal nav */}
      <nav className="mb-6 md:hidden">
        <div className="flex gap-1 overflow-x-auto rounded-xl border border-border-default bg-bg-surface p-1.5">
          {sidebarLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                isActive(link.href)
                  ? "bg-accent-pink/10 text-accent-pink"
                  : "text-text-2 hover:bg-bg-hover hover:text-text-1"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </div>
      </nav>

      <div className="flex gap-8">
        {/* Desktop sidebar */}
        <aside className="hidden w-52 shrink-0 md:block">
          <div className="admin-sidebar sticky top-6">
            <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-text-3">
              Admin
            </p>
            <nav className="flex flex-col gap-0.5">
              {sidebarLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`relative rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
                    isActive(link.href)
                      ? "bg-accent-pink/10 text-accent-pink"
                      : "text-text-2 hover:bg-bg-hover hover:text-text-1"
                  }`}
                >
                  <span
                    className={`nav-indicator absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent-pink ${
                      isActive(link.href) ? "opacity-100 scale-y-100" : "opacity-0 scale-y-0"
                    }`}
                  />
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
        </aside>

        {/* Main content */}
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </>
  );
}
