import AdminGuard from "@/components/AdminGuard";

export const metadata = {
  title: "Admin — Cadence",
  robots: { index: false, follow: false },
};

const sidebarLinks = [
  { label: "Dashboard", href: "/admin" },
  { label: "Users", href: "/admin/users" },
  { label: "Waitlist", href: "/admin/waitlist" },
  { label: "Marketing", href: "/admin/marketing" },
  { label: "Activity", href: "/admin/activity" },
  { label: "Webhooks", href: "/admin/webhooks" },
] as const;

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl px-6 pt-28 pb-24">
      <AdminGuard>
        <div className="flex gap-8">
          {/* Sidebar */}
          <aside className="hidden w-48 shrink-0 md:block">
            <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-[var(--text-3)]">
              Admin
            </p>
            <nav className="flex flex-col gap-1">
              {sidebarLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-text-2 transition-colors hover:bg-bg-glass-hover hover:text-text-1"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </aside>

          {/* Main content */}
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      </AdminGuard>
    </div>
  );
}
