"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, X, ArrowUpRight, LogOut, User } from "lucide-react";
import type { AuthUser } from "@/lib/api/types";

const NAV_LINKS = [
  { label: "Home", href: "/#home" },
  { label: "Explore Shops", href: "/#explore-shops" },
  { label: "About", href: "/#experience" },
  { label: "How It Works", href: "/#how-it-works" }
];

interface NavbarProps {
  variant?: "overlay" | "solid";
}

export function Navbar({ variant = "overlay" }: NavbarProps) {
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const isSolid = variant === "solid" || scrolled;

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: AuthUser | null } | null) => {
        if (active && data?.user) {
          setUser(data.user);
        }
      })
      .catch(() => {
        // Ignore silent session probe failures
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      setMobileOpen(false);
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
        isSolid
          ? "border-b border-charcoal/10 bg-cream/95 py-3.5 text-charcoal backdrop-blur-md"
          : "bg-gradient-to-b from-charcoal/60 via-charcoal/25 to-transparent py-4 text-cream"
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 lg:px-10">
        <Link
          href="/#home"
          className="group flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-[0.18em] whitespace-nowrap uppercase focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
        >
          <span
            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full transition-colors duration-300 ${
              isSolid ? "bg-forest" : "bg-cream"
            }`}
          />
          <span>Immersive India</span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 xl:gap-8 lg:flex"
        >
          {!user &&
            NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`text-xs font-medium tracking-[0.13em] whitespace-nowrap uppercase transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                  isSolid ? "text-charcoal" : "text-cream/95"
                }`}
              >
                {item.label}
              </Link>
            ))}
          {user && (
            <Link
              href="/dashboard"
              className={`text-xs font-semibold tracking-[0.13em] whitespace-nowrap uppercase transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                isSolid ? "text-forest" : "text-cream"
              }`}
            >
              Dashboard
            </Link>
          )}
        </nav>

        <div className="hidden shrink-0 items-center gap-4 lg:flex">
          {user ? (
            <>
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs whitespace-nowrap ${
                  isSolid
                    ? "border-charcoal/15 bg-beige/70 text-charcoal"
                    : "border-cream/25 bg-charcoal/35 text-cream backdrop-blur-sm"
                }`}
              >
                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-[110px] truncate font-medium">
                  {user.fullName}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] tracking-[0.08em] uppercase ${
                    isSolid
                      ? "bg-forest text-cream"
                      : "bg-cream/90 text-charcoal"
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className={`inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.13em] whitespace-nowrap uppercase transition-opacity hover:opacity-70 disabled:opacity-50 ${
                  isSolid ? "text-charcoal" : "text-cream/95"
                }`}
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{signingOut ? "Signing Out..." : "Sign Out"}</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={`text-xs font-medium tracking-[0.13em] whitespace-nowrap uppercase transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                  isSolid ? "text-charcoal" : "text-cream/95"
                }`}
              >
                Login
              </Link>
              <Link
                href="/register"
                className={`text-xs font-medium tracking-[0.13em] whitespace-nowrap uppercase transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                  isSolid ? "text-charcoal" : "text-cream/95"
                }`}
              >
                Register
              </Link>
            </>
          )}

          {!user && (
            <Link
              href="/#explore-shops"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold tracking-[0.12em] whitespace-nowrap uppercase transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                isSolid
                  ? "bg-forest text-cream hover:bg-forest-dark"
                  : "bg-cream text-charcoal hover:bg-beige"
              }`}
            >
              <span>Explore Now</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </div>

        <button
          type="button"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors lg:hidden ${
            isSolid
              ? "text-charcoal hover:bg-charcoal/5"
              : "text-cream hover:bg-cream/10"
          }`}
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-0 top-[64px] bottom-0 z-40 flex flex-col justify-between bg-cream px-6 py-10 text-charcoal lg:hidden"
          >
            {!user && (
              <nav
                aria-label="Mobile navigation"
                className="flex flex-col gap-6 border-t border-charcoal/10 pt-8"
              >
                {NAV_LINKS.map((item, idx) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-baseline justify-between border-b border-charcoal/10 pb-4 text-2xl font-medium tracking-tight"
                  >
                    <span>{item.label}</span>
                    <span className="font-mono text-xs text-stone">
                      0{idx + 1}
                    </span>
                  </Link>
                ))}
              </nav>
            )}

            <div className="flex flex-col gap-3 pt-6">
              {user ? (
                <>
                  <div className="flex items-center justify-between border border-charcoal/12 bg-beige/60 px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <User className="h-4 w-4 text-forest" aria-hidden="true" />
                      <span className="text-sm font-medium">{user.fullName}</span>
                    </div>
                    <span className="rounded-full bg-forest px-2.5 py-0.5 font-mono text-[10px] tracking-[0.1em] text-cream uppercase">
                      {user.role}
                    </span>
                  </div>
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileOpen(false)}
                    className="flex w-full items-center justify-center rounded-full bg-forest px-6 py-3.5 text-xs font-semibold tracking-[0.14em] text-cream uppercase"
                  >
                    Open Dashboard
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={signingOut}
                    className="flex w-full items-center justify-center gap-2 rounded-full border border-charcoal/20 px-6 py-3.5 text-xs font-semibold tracking-[0.14em] uppercase"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{signingOut ? "Signing Out..." : "Sign Out"}</span>
                  </button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex w-full items-center justify-center rounded-full border border-charcoal/20 px-5 py-3.5 text-xs font-semibold tracking-[0.14em] uppercase"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className="flex w-full items-center justify-center rounded-full border border-charcoal/20 bg-beige px-5 py-3.5 text-xs font-semibold tracking-[0.14em] uppercase"
                  >
                    Register
                  </Link>
                </div>
              )}
              {!user && (
                <Link
                  href="/#explore-shops"
                  onClick={() => setMobileOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-forest px-6 py-3.5 text-xs font-semibold tracking-[0.14em] text-cream uppercase"
                >
                  <span>Explore Now</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
