"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";

const EXPERIENCE_BLOCKS = [
  {
    number: "01",
    title: "Explore Real Stores",
    description:
      "Discover real physical shops through their virtual digital twins.",
    detail:
      "Walk through authentic Indian neighbourhood storefronts with spatial depth, familiar aisle layouts, and real-world atmosphere.",
    tag: "Digital Twin Architecture",
  },
  {
    number: "02",
    title: "Discover Products",
    description:
      "Explore shelves and access product information through interactive product hotspots.",
    detail:
      "Inspect brands, package sizes, INR pricing, and live availability directly from the store's verified catalogue.",
    tag: "Shelf-Level Discovery",
  },
  {
    number: "03",
    title: "Shopkeeper Interaction",
    description:
      "Discover the planned ability to interact with shopkeepers inside the virtual environment.",
    detail:
      "Designed to preserve the personal trust of local retail—asking about stock, alternatives, and recommendations.",
    tag: "Planned Experience",
  },
];

export function Experience() {
  const [activeIndex, setActiveIndex] = useState(0);

  return (
    <section
      id="experience"
      className="border-t border-charcoal/10 bg-beige py-24 lg:py-36"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-16 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-28">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className="mb-4 font-mono text-xs tracking-[0.2em] text-olive uppercase">
                The Experience
              </p>
              <h2 className="text-4xl leading-[1.06] font-semibold tracking-tight text-charcoal sm:text-5xl lg:text-6xl">
                Not just shopping.
                <br />
                An experience.
              </h2>
              <p className="mt-6 max-w-md text-base leading-relaxed text-stone">
                Built around the spatial familiarity of Indian neighbourhood
                stores—preserving aisle layout, shelf context, and personal
                trust.
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{
                duration: 0.8,
                delay: 0.12,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="group relative mt-10 aspect-[4/3] w-full overflow-hidden bg-sand"
            >
              <Image
                src="/images/experience-store.jpg"
                alt="Editorial view of an Indian neighbourhood grocery store counter and wooden shelves"
                fill
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              />
            </motion.div>
          </div>

          <div className="flex flex-col divide-y divide-charcoal/12 border-y border-charcoal/12 lg:col-span-7">
            {EXPERIENCE_BLOCKS.map((block, index) => {
              const isActive = activeIndex === index;
              return (
                <motion.button
                  key={block.number}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  onMouseEnter={() => setActiveIndex(index)}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{
                    duration: 0.65,
                    delay: index * 0.1,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className={`group relative w-full text-left transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
                    isActive ? "bg-cream/65 px-6 sm:px-8" : "px-2 sm:px-4"
                  } py-10 first:pt-8 last:pb-8 lg:py-12`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="experience-active-bar"
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 left-0 w-1 bg-forest"
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono text-xs tracking-[0.2em] text-forest uppercase">
                      {block.number}
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.12em] uppercase ${
                        block.number === "03"
                          ? "border border-olive/40 text-olive"
                          : "bg-cream/80 text-stone"
                      }`}
                    >
                      {block.tag}
                    </span>
                  </div>

                  <h3 className="mt-5 text-2xl font-medium tracking-tight text-charcoal sm:text-3xl">
                    {block.number} — {block.title}
                  </h3>
                  <p className="mt-4 max-w-xl text-base leading-relaxed text-stone">
                    {block.description}
                  </p>
                  <AnimatePresence initial={false}>
                    {isActive && (
                      <motion.p
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.28 }}
                        className="mt-3 max-w-xl overflow-hidden text-sm leading-relaxed text-charcoal/85"
                      >
                        {block.detail}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
