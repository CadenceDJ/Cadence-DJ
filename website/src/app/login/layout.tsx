import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In — Cadence",
  description: "Sign in to your Cadence account.",
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
