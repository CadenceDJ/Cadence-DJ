"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

export default function AdminGuard({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const [adminStatus, setAdminStatus] = useState<"loading" | "allowed" | "denied">("loading");

  useEffect(() => {
    if (status !== "authenticated") return;

    fetch("/api/admin/check")
      .then((r) => r.json())
      .then((data) => {
        setAdminStatus(data.isAdmin ? "allowed" : "denied");
      })
      .catch(() => setAdminStatus("denied"));
  }, [status]);

  if (status === "loading" || adminStatus === "loading") {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border-glass-strong border-t-accent-pink" />
      </div>
    );
  }

  if (adminStatus === "denied") {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <h1 className="text-2xl font-bold text-text-1">Access Denied</h1>
        <p className="mt-2 text-sm text-text-3">You don&apos;t have permission to view this page.</p>
        <button
          onClick={() => router.push("/")}
          className="mt-6 rounded-full bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple px-6 py-2 text-sm font-semibold text-white"
        >
          Go Home
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
