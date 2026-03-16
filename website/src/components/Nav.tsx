"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import type { Session } from "next-auth";
import { siteConfig } from "@/lib/site-config";
import CadenceLogo from "@/components/CadenceLogo";

function NavProfileMenu({ session, isAdminUser }: { session: Session | null; isAdminUser: boolean }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="group relative flex items-center"
        aria-label="Account menu"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls="nav-profile-menu"
      >
        {session?.user?.image ? (
          <Image
            src={session.user.image}
            alt="Account"
            width={32}
            height={32}
            className="rounded-full ring-2 ring-transparent transition-all group-hover:ring-accent-pink/40"
          />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-pink text-xs font-bold text-white ring-2 ring-transparent transition-all group-hover:ring-accent-pink/40">
            {(session?.user?.name?.[0] ?? session?.user?.email?.[0] ?? "U").toUpperCase()}
          </span>
        )}
      </button>

      {open && (
        <div role="menu" id="nav-profile-menu" className="absolute right-0 top-full mt-2 w-52 rounded-xl border border-border-hover bg-bg-elevated shadow-[0_16px_48px_rgba(0,0,0,0.5)] overflow-hidden">
          <div className="border-b border-border-default px-4 py-3">
            <p className="truncate text-sm font-semibold text-text-1">
              {session?.user?.name ?? "Account"}
            </p>
            <p className="truncate text-xs text-text-3">
              {session?.user?.email}
            </p>
          </div>

          <div className="py-1.5">
            <Link
              href="/download"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="group flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-bg-hover"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-accent-pink">
                <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
              </span>
              <span className="text-accent-pink">
                Download App
              </span>
            </Link>
            <div className="mx-3 my-1 h-px bg-border-default" />
            <Link
              href="/account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
            >
              <svg className="h-4 w-4 text-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
              </svg>
              Account
            </Link>
            <Link
              href="/account/devices"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
            >
              <svg className="h-4 w-4 text-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12" />
              </svg>
              Devices
            </Link>
            {isAdminUser && (
              <>
                <div className="my-1.5 mx-3 h-px bg-border-default" />
                <Link
                  href="/admin"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2 text-sm text-accent-pink/80 transition-colors hover:bg-bg-hover hover:text-accent-pink"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Admin
                </Link>
              </>
            )}
          </div>

          <div className="border-t border-border-default py-1.5">
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                signOut({ callbackUrl: "/" });
              }}
              className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-text-3 transition-colors hover:bg-bg-hover hover:text-text-1"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
              Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const navLinks = [
  { label: "Features", href: siteConfig.links.product },
  { label: "How It Works", href: siteConfig.links.howItWorks },
  { label: "Pricing", href: siteConfig.links.pricing },
  { label: "Guides", href: siteConfig.links.blog },
] as const;

export default function Nav() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const isAuth = status === "authenticated";
  const [isAdminUser, setIsAdminUser] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
      className={`
        sticky top-0 z-50
        transition-all duration-300
        ${
          scrolled
            ? "nav-scrolled"
            : "bg-transparent"
        }
      `}
    >
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/" className="flex items-center gap-2" aria-label="Cadence home">
          <CadenceLogo size={22} />
          <span className="text-xl font-bold tracking-tight text-text-1">
            {siteConfig.name}
          </span>
        </Link>

        <ul className="hidden items-center gap-8 md:flex">
          {navLinks.map((link) => {
            const isActive =
              pathname === link.href || pathname.startsWith(link.href + "/");
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className={`
                    text-sm font-medium transition-colors
                    ${isActive
                      ? "text-text-1"
                      : "text-text-2 hover:text-text-1"
                    }
                  `}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="hidden items-center gap-3 md:flex">
          {isAuth ? (
            <NavProfileMenu
              session={session}
              isAdminUser={isAdminUser}
            />
          ) : (
            <>
              <Link
                href="/login"
                className="text-sm font-medium text-text-2 transition-colors hover:text-text-1"
              >
                Log in
              </Link>
              <Link
                href="/waitlist"
                className="
                  rounded-[10px] px-5 py-2 text-sm font-semibold
                  btn-gradient
                  shadow-[0_2px_12px_rgba(216,92,116,0.2)]
                  transition-all
                "
              >
                Join Waitlist
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="
            flex h-10 w-10 items-center justify-center rounded-lg
            text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1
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

      {mobileOpen && (
        <div className="border-t border-border-default bg-bg-base md:hidden">
          <ul className="flex flex-col gap-1 px-6 py-4">
            {navLinks.map((link) => {
              const isActive =
                pathname === link.href || pathname.startsWith(link.href + "/");
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className={`
                      block rounded-lg px-4 py-3 text-sm font-medium transition-colors
                      ${isActive
                        ? "bg-bg-hover text-text-1"
                        : "text-text-2 hover:bg-bg-hover hover:text-text-1"
                      }
                    `}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}

            <li className="my-1 border-t border-border-default" />
            <li>
              <Link
                href="/support"
                onClick={() => setMobileOpen(false)}
                className="block rounded-lg px-4 py-3 text-sm font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
              >
                Support
              </Link>
            </li>

            {isAuth ? (
              <>
                <li>
                  <Link
                    href="/account"
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-lg px-4 py-3 text-sm font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
                  >
                    Account
                  </Link>
                </li>
                {isAdminUser && (
                  <li>
                    <Link
                      href="/admin"
                      onClick={() => setMobileOpen(false)}
                      className="block rounded-lg px-4 py-3 text-sm font-medium text-accent-pink transition-colors hover:bg-bg-hover"
                    >
                      Admin
                    </Link>
                  </li>
                )}
                <li>
                  <button
                    onClick={() => {
                      setMobileOpen(false);
                      signOut({ callbackUrl: "/" });
                    }}
                    className="block w-full rounded-lg px-4 py-3 text-left text-sm font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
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
                    className="block rounded-lg px-4 py-3 text-sm font-medium text-text-2 transition-colors hover:bg-bg-hover hover:text-text-1"
                  >
                    Log in
                  </Link>
                </li>
                <li className="mt-2">
                  <Link
                    href="/waitlist"
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-[10px] px-5 py-3 text-center text-sm font-semibold btn-gradient shadow-[0_2px_12px_rgba(216,92,116,0.2)]"
                  >
                    Join Waitlist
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
