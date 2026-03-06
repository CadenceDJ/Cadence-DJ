"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import Button from "@/components/Button";

interface CheckoutButtonProps {
  priceId?: string;
  plan?: string;
  interval?: "monthly" | "annual";
  promoCode?: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
  className?: string;
}

export default function CheckoutButton({
  priceId,
  plan,
  interval,
  promoCode,
  children,
  variant = "primary",
  className,
}: CheckoutButtonProps) {
  const { status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleClick() {
    if (status !== "authenticated") {
      router.push("/signup");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceId, plan, interval, promoCode }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Something went wrong. Please try again.");
        setLoading(false);
        return;
      }

      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        setError("Unable to start checkout. Please try again.");
        setLoading(false);
      }
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div>
      <Button
        variant={variant}
        size="md"
        className={className}
        onClick={handleClick}
        disabled={loading}
      >
        {loading ? "Loading..." : children}
      </Button>
      {error && (
        <p className="mt-2 text-sm text-accent-red">{error}</p>
      )}
    </div>
  );
}
