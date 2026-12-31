"use client";

import { useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";

const SHOWCASE_ITEMS = [
  {
    id: "aisles",
    src: "/images/showcase-shelves.jpg",
    alt: "Illustrative Indian retail grocery aisle with packaged foods, cooking oils, and household essentials",
    title: "Grocery Aisles & Packaged Essentials",
    subtitle: "Full aisle perspective designed for spatial product discovery.",
    badge: "Aisle Twin",
  },
  {
    id: "spices",
    src: "/images/kirana-spices.jpg",
    alt: "Warm-lit Indian kirana shelving with glass jars of spices, grains, pulses, and brass canisters",
    title: "Spices, Grains & Pantry Jars",
    subtitle: "Shelf-level clarity for local staples, pulses, and artisanal jars.",
    badge: "Shelf Detail",
  },
  {
    id: "counter",
    src: "/images/local-storefront.jpg",
    alt: "Golden-hour Indian neighbourhood retail counter with warm pendant lighting and neatly stocked shelves",
    title: "Golden-Hour Storefront Counter",
    subtitle: "Welcoming local store atmosphere preserved in digital form.",
    badge: "Storefront",
  },
] as const;

export function VisualShowcase() {
  const [focusedId, setFocusedId] = useState<string>("aisles");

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
            brass-accented counters, Indian neighbourhood retail carries its own
            rhythm, lighting, and sense of place.
          </motion.p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          <motion.figure
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            onMouseEnter={() => setFocusedId(SHOWCASE_ITEMS[0].id)}
            className="group lg:col-span-8"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-sand">
              <Image
                src={SHOWCASE_ITEMS[0].src}
                alt={SHOWCASE_ITEMS[0].alt}
                fill
                sizes="(max-width: 1024px) 100vw, 66vw"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-charcoal/70 via-transparent to-transparent opacity-80 transition-opacity duration-300 group-hover:opacity-95"
              />
              <div className="absolute right-6 bottom-6 left-6 flex items-end justify-between gap-4 text-cream">
                <div>
                  <span className="inline-block rounded-full bg-cream/90 px-3 py-1 font-mono text-[10px] tracking-[0.14em] text-charcoal uppercase">
                    {SHOWCASE_ITEMS[0].badge}
                  </span>
                  <p className="mt-2.5 text-xl font-medium tracking-tight">
                    {SHOWCASE_ITEMS[0].title}
                  </p>
                  <p className="mt-1 text-xs text-beige/85">
                    {SHOWCASE_ITEMS[0].subtitle}
                  </p>
                </div>
              </div>
            </div>
            <figcaption className="mt-3 flex items-center justify-between font-mono text-[11px] tracking-[0.14em] text-stone uppercase">
              <span>{SHOWCASE_ITEMS[0].title}</span>
              <span>
                {focusedId === SHOWCASE_ITEMS[0].id
                  ? "Highlighted"
                  : "Illustrative Concept"}
              </span>
            </figcaption>
          </motion.figure>

          <div className="flex flex-col gap-6 lg:col-span-4 lg:gap-8">
            {SHOWCASE_ITEMS.slice(1).map((item, idx) => (
              <motion.figure
                key={item.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: 0.75,
                  delay: 0.1 + idx * 0.08,
                  ease: [0.22, 1, 0.36, 1],
                }}
                onMouseEnter={() => setFocusedId(item.id)}
                className="group"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-sand">
                  <Image
                    src={item.src}
                    alt={item.alt}
                    fill
                    sizes="(max-width: 1024px) 100vw, 33vw"
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.05]"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-charcoal/65 via-transparent to-transparent opacity-75 transition-opacity duration-300 group-hover:opacity-90"
                  />
                  <div className="absolute right-4 bottom-4 left-4 text-cream">
                    <span className="inline-block rounded-full bg-cream/90 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.12em] text-charcoal uppercase">
                      {item.badge}
                    </span>
                    <p className="mt-1.5 text-sm font-medium">{item.title}</p>
                  </div>
                </div>
                <figcaption className="mt-3 flex items-center justify-between font-mono text-[11px] tracking-[0.14em] text-stone uppercase">
                  <span>{item.title}</span>
                  {focusedId === item.id && (
                    <span className="text-forest">Active</span>
                  )}
                </figcaption>
              </motion.figure>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
