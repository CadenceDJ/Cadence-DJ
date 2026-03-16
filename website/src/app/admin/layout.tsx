"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminNav from "./AdminNav";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    fetch("/api/admin/check")
      .then((r) => r.json())
      .then((d) => {
        if (d.isAdmin) {
          setAuthorized(true);
        } else {
          router.replace("/");
        }
      })
      .catch(() => router.replace("/"))
      .finally(() => setChecking(false));
  }, [router]);

  if (checking) {
    return (
      <div className="admin-shell mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex items-center justify-center py-32">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-border-default border-t-accent-pink" />
        </div>
      </div>
    );
  }

  if (!authorized) return null;

  return (
    <div className="admin-shell mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <AdminNav>{children}</AdminNav>
    </div>
  );
}
