"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowDownRight, ArrowRight } from "lucide-react";

export function Hero() {
  return (
    <section
      id="home"
      className="relative flex min-h-screen w-full items-end overflow-hidden bg-charcoal text-cream"
    >
      <motion.div
        initial={{ scale: 1.07, opacity: 0.85 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0"
      >
        <Image
          src="/images/hero-store.jpg"
          alt="Warm-lit modern Indian grocery store interior with stocked shelves of spices, grains, and packaged essentials"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-charcoal/90 via-charcoal/45 to-charcoal/35"
        />
      </motion.div>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pt-36 pb-16 lg:px-10 lg:pb-24">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="mb-5 font-mono text-xs tracking-[0.22em] text-beige/85 uppercase"
            >
              Spatial Retail Platform — India
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.8,
                delay: 0.25,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="text-5xl leading-[0.98] font-semibold tracking-tight text-cream sm:text-7xl lg:text-[5.5rem]"
            >
              STEP INSIDE.
              <br />
              SHOP BEYOND.
            </motion.h1>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.8,
              delay: 0.4,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="flex flex-col gap-7 lg:col-span-4"
          >
            <p className="text-base leading-relaxed text-beige/90 sm:text-lg">
              Discover the shops around you in a whole new dimension. Explore
              real stores through immersive 3D experiences and discover products
              like never before.
            </p>

            <div className="flex flex-wrap items-center gap-3.5">
              <Link
                href="/#explore-shops"
                className="inline-flex items-center gap-2.5 rounded-full bg-cream px-6 py-3.5 text-xs font-semibold tracking-[0.14em] text-charcoal uppercase transition-colors duration-300 hover:bg-beige focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream"
              >
                <span>Explore Virtual Shops</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/#how-it-works"
                className="inline-flex items-center gap-2 rounded-full border border-cream/35 px-6 py-3.5 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors duration-300 hover:border-cream hover:bg-cream/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cream"
              >
                <span>Discover How It Works</span>
                <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
