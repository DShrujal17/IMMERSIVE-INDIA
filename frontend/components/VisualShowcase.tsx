"use client";

import Image from "next/image";
import { motion } from "framer-motion";

export function VisualShowcase() {
  return (
    <section
      id="showcase"
      className="border-t border-charcoal/10 bg-beige py-24 lg:py-36"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <div className="mb-16 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-7"
          >
            <p className="mb-4 font-mono text-xs tracking-[0.2em] text-olive uppercase">
              Illustrative Store Environments
            </p>
            <h2 className="text-4xl leading-[1.06] font-semibold tracking-tight text-charcoal sm:text-5xl lg:text-6xl">
              Every store has a story.
            </h2>
          </motion.div>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="text-base leading-relaxed text-stone lg:col-span-5"
          >
            From neatly stacked rice and grains to everyday packaged foods and
            household essentials, Indian neighbourhood retail carries its own
            rhythm, lighting, and sense of place.
          </motion.p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          <motion.figure
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-8"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-sand">
              <Image
                src="/images/showcase-shelves.jpg"
                alt="Illustrative Indian retail grocery aisle with packaged foods, cooking oils, and household essentials"
                fill
                sizes="(max-width: 1024px) 100vw, 66vw"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-3 flex items-center justify-between font-mono text-[11px] tracking-[0.14em] text-stone uppercase">
              <span>Grocery Aisles &amp; Packaged Essentials</span>
              <span>Illustrative Concept</span>
            </figcaption>
          </motion.figure>

          <div className="flex flex-col gap-6 lg:col-span-4 lg:gap-8">
            <motion.figure
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: 0.75,
                delay: 0.1,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-sand">
                <Image
                  src="/images/experience-store.jpg"
                  alt="Illustrative neighbourhood store wooden shelves with jars of spices, rice, and grains"
                  fill
                  sizes="(max-width: 1024px) 100vw, 33vw"
                  className="object-cover object-left"
                />
              </div>
              <figcaption className="mt-3 font-mono text-[11px] tracking-[0.14em] text-stone uppercase">
                Rice, Grains &amp; Pantry Jars
              </figcaption>
            </motion.figure>

            <motion.figure
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: 0.75,
                delay: 0.18,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-sand">
                <Image
                  src="/images/hero-store.jpg"
                  alt="Illustrative Indian retail store interior lighting and shelf perspective"
                  fill
                  sizes="(max-width: 1024px) 100vw, 33vw"
                  className="object-cover object-right"
                />
              </div>
              <figcaption className="mt-3 font-mono text-[11px] tracking-[0.14em] text-stone uppercase">
                Warm Interior Perspective
              </figcaption>
            </motion.figure>
          </div>
        </div>
      </div>
    </section>
  );
}
