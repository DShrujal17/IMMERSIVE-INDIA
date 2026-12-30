"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, X, ArrowUpRight } from "lucide-react";

const NAV_LINKS = [
  { label: "Home", href: "/#home" },
  { label: "Explore Shops", href: "/#explore-shops" },
  { label: "How It Works", href: "/#how-it-works" },
  { label: "About", href: "/#experience" },
];

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const loginUrl = process.env.NEXT_PUBLIC_LOGIN_URL || "/#explore-shops";

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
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

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
        scrolled
          ? "border-b border-charcoal/10 bg-cream/92 py-3.5 text-charcoal backdrop-blur-md"
          : "bg-gradient-to-b from-charcoal/55 via-charcoal/25 to-transparent py-5 text-cream"
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 lg:px-10">
        <Link
          href="/#home"
          className="group flex items-center gap-3 text-sm font-semibold tracking-[0.18em] uppercase focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
        >
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full transition-colors duration-300 ${
              scrolled ? "bg-forest" : "bg-cream"
            }`}
          />
          <span>Immersive India</span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-9 md:flex"
        >
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`text-xs font-medium tracking-[0.14em] uppercase transition-opacity duration-200 hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                scrolled ? "text-charcoal" : "text-cream/95"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-5 md:flex">
          <Link
            href={loginUrl}
            title="Configurable login route (no auth backend in landing scope)"
            className={`text-xs font-medium tracking-[0.14em] uppercase transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
              scrolled ? "text-charcoal" : "text-cream/95"
            }`}
          >
            Login
          </Link>
          <Link
            href="/#explore-shops"
            className={`inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold tracking-[0.12em] uppercase transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
              scrolled
                ? "bg-forest text-cream hover:bg-forest-dark"
                : "bg-cream text-charcoal hover:bg-beige"
            }`}
          >
            <span>Explore Now</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
          className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors md:hidden ${
            scrolled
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
            className="fixed inset-x-0 top-[64px] bottom-0 z-40 flex flex-col justify-between bg-cream px-6 py-10 text-charcoal md:hidden"
          >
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

            <div className="flex flex-col gap-3 pt-6">
              <Link
                href={loginUrl}
                onClick={() => setMobileOpen(false)}
                className="flex w-full items-center justify-center rounded-full border border-charcoal/20 px-6 py-3.5 text-xs font-semibold tracking-[0.14em] uppercase"
              >
                Login
              </Link>
              <Link
                href="/#explore-shops"
                onClick={() => setMobileOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-forest px-6 py-3.5 text-xs font-semibold tracking-[0.14em] text-cream uppercase"
              >
                <span>Explore Now</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
