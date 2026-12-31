"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, UserPlus } from "lucide-react";

export function FinalCTA() {
  return (
    <section
      id="final-cta"
      className="bg-forest py-24 text-cream lg:py-36"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 22 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col items-start justify-between gap-10 lg:flex-row lg:items-end"
        >
          <div className="max-w-2xl">
            <p className="mb-4 font-mono text-xs tracking-[0.2em] text-beige/75 uppercase">
              Begin Exploring
            </p>
            <h2 className="text-4xl leading-[1.04] font-semibold tracking-tight text-cream sm:text-6xl lg:text-7xl">
              Ready to step inside?
            </h2>
            <p className="mt-5 text-base leading-relaxed text-beige/85 sm:text-lg">
              Your next shopping experience is just one click away.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3.5">
            <Link
              href="/register"
              className="inline-flex shrink-0 items-center gap-2.5 rounded-full border border-cream/35 px-7 py-4 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors duration-300 hover:border-cream hover:bg-cream/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>Create Account</span>
            </Link>
            <Link
              href="/#explore-shops"
              className="inline-flex shrink-0 items-center gap-3 rounded-full bg-cream px-8 py-4 text-xs font-semibold tracking-[0.14em] text-charcoal uppercase transition-colors duration-300 hover:bg-beige focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream"
            >
              <span>Explore Virtual Shops</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
