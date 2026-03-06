import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "You're All Set — Cadence",
  robots: { index: false, follow: false },
};

export default function CheckoutSuccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
