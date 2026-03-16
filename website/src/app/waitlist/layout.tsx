import type { ReactNode } from "react";
import { siteConfig } from "@/lib/site-config";

export const metadata = {
  title: "Join the Waitlist",
  description:
    "Sign up for early access to Cadence, the native macOS DJ library manager. Be the first to organize, clean, and sync your rekordbox and Serato libraries.",
  alternates: { canonical: `${siteConfig.url}/waitlist` },
};

export default function WaitlistLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
