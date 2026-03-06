import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Account — Cadence",
  description: "Create your free Cadence account to manage your DJ library.",
};

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
