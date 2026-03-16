import AccountNav from "@/components/AccountNav";

export const metadata = {
  title: "Account — Cadence",
  robots: { index: false, follow: false },
};

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-4 pb-24">
      <div className="flex flex-col md:flex-row md:gap-10">
        {/* Sidebar / mobile tabs */}
        <div className="mb-6 md:mb-0 md:w-52 flex-shrink-0">
          <AccountNav />
        </div>

        {/* Content area — preserves existing max-w-2xl page width */}
        <div className="min-w-0 flex-1 max-w-2xl">
          {children}
        </div>
      </div>
    </div>
  );
}
