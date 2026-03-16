"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sidebarLinks = [
  { label: "Dashboard", href: "/admin", color: "#D85C74" },
  { label: "Users", href: "/admin/users", color: "#E8A93E" },
  { label: "Waitlist", href: "/admin/waitlist", color: "#C47AAC" },
  { label: "Marketing", href: "/admin/marketing", color: "#6656B2" },
  { label: "Beta", href: "/admin/beta", color: "#D85C74" },
  { label: "Backups", href: "/admin/backups", color: "#E8A93E" },
  { label: "Referrals", href: "/admin/referrals", color: "#C47AAC" },
  { label: "Downloads", href: "/admin/downloads", color: "#6656B2" },
  { label: "Activity", href: "/admin/activity", color: "#E8A93E" },
  { label: "Webhooks", href: "/admin/webhooks", color: "#D85C74" },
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
                  ? ""
                  : "text-text-2 hover:bg-bg-hover hover:text-text-1"
              }`}
              style={isActive(link.href) ? { backgroundColor: `${link.color}15`, color: link.color } : undefined}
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
                      ? ""
                      : "text-text-2 hover:bg-bg-hover hover:text-text-1"
                  }`}
                  style={isActive(link.href) ? { backgroundColor: `${link.color}15`, color: link.color } : undefined}
                >
                  <span
                    className={`nav-indicator absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full ${
                      isActive(link.href) ? "opacity-100 scale-y-100" : "opacity-0 scale-y-0"
                    }`}
                    style={{ backgroundColor: link.color }}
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
