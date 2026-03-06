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
    <div className="mx-auto max-w-3xl px-6 pt-32 pb-24">
      <AccountNav />
      {children}
    </div>
  );
}
