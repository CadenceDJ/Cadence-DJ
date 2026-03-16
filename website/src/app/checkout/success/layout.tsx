import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "You're All Set — Cadence",
  description: "Your purchase is confirmed. Welcome to Cadence — your DJ library management tool for macOS.",
  robots: { index: false, follow: false },
};

export default function CheckoutSuccessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
