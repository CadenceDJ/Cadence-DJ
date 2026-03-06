"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSession, signOut } from "next-auth/react";
import { siteConfig } from "@/lib/site-config";
import CadenceLogo from "@/components/CadenceLogo";

const navLinks = [
  { label: "Product", href: siteConfig.links.product },
  { label: "How It Works", href: siteConfig.links.howItWorks },
  { label: "Pricing", href: siteConfig.links.pricing },
  { label: "Guides", href: siteConfig.links.blog },
] as const;

export default function Nav() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: session, status } = useSession();
  const isAuth = status === "authenticated";
  const [isAdminUser, setIsAdminUser] = useState(false);

  useEffect(() => {
    if (!isAuth) {
      setIsAdminUser(false);
      return;
    }
    fetch("/api/admin/check")
      .then((r) => r.json())
      .then((d) => setIsAdminUser(d.isAdmin === true))
      .catch(() => setIsAdminUser(false));
  }, [isAuth]);

  return (
    <header
      className="
        sticky top-0 z-50
        border-b border-border-glass
        bg-[var(--bg-surface)]/80
        backdrop-blur-xl
      "
    >
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        {/* ── Logo ──────────────────────────────────── */}
        <Link href="/" className="flex items-center gap-2">
          <CadenceLogo size={22} />
          <span className="gradient-text text-xl font-bold tracking-tight">
            {siteConfig.name}
          </span>
        </Link>

        {/* ── Desktop links ─────────────────────────── */}
        <ul className="hidden items-center gap-8 md:flex">
          {navLinks.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="
                  text-sm font-medium text-text-2
                  transition-colors hover:text-text-1
                "
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>

        {/* ── Desktop auth area ──────────────────────── */}
        <div className="hidden items-center gap-4 md:flex">
          {isAuth ? (
            <>
              {isAdminUser && (
                <Link
                  href="/admin"
                  className="text-sm font-medium text-accent-pink transition-colors hover:text-accent-orange"
                >
                  Admin
                </Link>
              )}
              <Link
                href="/account"
                className="flex items-center gap-2 text-sm font-medium text-text-2 transition-colors hover:text-text-1"
              >
                {session?.user?.image ? (
                  <Image
                    src={session.user.image}
                    alt=""
                    width={28}
                    height={28}
                    className="rounded-full"
                  />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-accent-orange to-accent-pink text-xs font-bold text-white">
                    {(session?.user?.name?.[0] ?? session?.user?.email?.[0] ?? "U").toUpperCase()}
                  </span>
                )}
                Account
              </Link>
              <button
                onClick={() => signOut({ callbackUrl: "/" })}
                className="text-sm font-medium text-text-2 transition-colors hover:text-text-1"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="text-sm font-medium text-text-2 transition-colors hover:text-text-1"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="
                  rounded-full px-5 py-2 text-sm font-semibold
                  bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple
                  text-white shadow-lg shadow-accent-pink/20
                  transition-opacity hover:opacity-90
                "
              >
                Sign up
              </Link>
            </>
          )}
        </div>

        {/* ── Mobile hamburger ─────────────────────── */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="
            flex h-10 w-10 items-center justify-center rounded-lg
            text-text-2 transition-colors hover:bg-bg-glass-hover hover:text-text-1
            md:hidden
          "
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {mobileOpen ? (
              <>
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </>
            ) : (
              <>
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="18" x2="20" y2="18" />
              </>
            )}
          </svg>
        </button>
      </nav>

      {/* ── Mobile menu panel ────────────────────── */}
      {mobileOpen && (
        <div
          className="
            border-t border-border-glass
            bg-[var(--bg-surface)]/95 backdrop-blur-xl
            md:hidden
          "
        >
          <ul className="flex flex-col gap-1 px-6 py-4">
            {navLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="
                    block rounded-lg px-4 py-3 text-sm font-medium
                    text-text-2 transition-colors
                    hover:bg-bg-glass-hover hover:text-text-1
                  "
                >
                  {link.label}
                </Link>
              </li>
            ))}

            {/* ── Mobile resource links ────────────── */}
            <li className="my-1 border-t border-border-glass" />
            <li>
              <Link
                href="/support"
                onClick={() => setMobileOpen(false)}
                className="
                  block rounded-lg px-4 py-3 text-sm font-medium
                  text-text-2 transition-colors
                  hover:bg-bg-glass-hover hover:text-text-1
                "
              >
                Support
              </Link>
            </li>
            <li>
              <Link
                href="/status"
                onClick={() => setMobileOpen(false)}
                className="
                  block rounded-lg px-4 py-3 text-sm font-medium
                  text-text-2 transition-colors
                  hover:bg-bg-glass-hover hover:text-text-1
                "
              >
                Status
              </Link>
            </li>

            {/* ── Mobile auth links ────────────────── */}
            {isAuth ? (
              <>
                {isAdminUser && (
                  <li>
                    <Link
                      href="/admin"
                      onClick={() => setMobileOpen(false)}
                      className="
                        block rounded-lg px-4 py-3 text-sm font-medium
                        text-accent-pink transition-colors
                        hover:bg-bg-glass-hover hover:text-accent-orange
                      "
                    >
                      Admin
                    </Link>
                  </li>
                )}
                <li>
                  <Link
                    href="/account"
                    onClick={() => setMobileOpen(false)}
                    className="
                      block rounded-lg px-4 py-3 text-sm font-medium
                      text-text-2 transition-colors
                      hover:bg-bg-glass-hover hover:text-text-1
                    "
                  >
                    Account
                  </Link>
                </li>
                <li>
                  <button
                    onClick={() => {
                      setMobileOpen(false);
                      signOut({ callbackUrl: "/" });
                    }}
                    className="
                      block w-full rounded-lg px-4 py-3 text-left text-sm font-medium
                      text-text-2 transition-colors
                      hover:bg-bg-glass-hover hover:text-text-1
                    "
                  >
                    Log out
                  </button>
                </li>
              </>
            ) : (
              <>
                <li>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="
                      block rounded-lg px-4 py-3 text-sm font-medium
                      text-text-2 transition-colors
                      hover:bg-bg-glass-hover hover:text-text-1
                    "
                  >
                    Log in
                  </Link>
                </li>
                <li className="mt-2">
                  <Link
                    href="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="
                      block rounded-full px-5 py-3 text-center text-sm font-semibold
                      bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple
                      text-white shadow-lg shadow-accent-pink/20
                    "
                  >
                    Sign up
                  </Link>
                </li>
              </>
            )}
          </ul>
        </div>
      )}
    </header>
  );
}
