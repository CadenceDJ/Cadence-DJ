import type { ReactNode } from "react";

export const metadata = {
  title: "Join the Waitlist | Cadence",
  description:
    "Sign up for early access to Cadence, the native macOS DJ library manager. Be the first to organize, clean, and sync your Rekordbox and Serato libraries.",
  alternates: { canonical: "https://cadencedj.com/waitlist" },
};

export default function WaitlistLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
