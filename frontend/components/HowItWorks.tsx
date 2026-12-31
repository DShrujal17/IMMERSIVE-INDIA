"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Compass, DoorOpen, MessageSquare, PackageSearch } from "lucide-react";

const STEPS = [
  {
    number: "01",
    title: "Discover",
    description: "Browse available shops.",
    icon: Compass,
  },
  {
    number: "02",
    title: "Enter",
    description: "Open a shop's virtual experience when it is published.",
    icon: DoorOpen,
  },
  {
    number: "03",
    title: "Explore",
    description: "Navigate through the store and discover products.",
    icon: PackageSearch,
  },
  {
    number: "04",
    title: "Connect",
    description:
      "View product details and discover the shopkeeper interaction experience when available.",
    icon: MessageSquare,
  },
];

export function HowItWorks() {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  return (
    <section
      id="how-it-works"
      className="border-t border-charcoal/10 bg-cream py-24 lg:py-36"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="mb-16 max-w-2xl lg:mb-24"
        >
          <p className="mb-4 font-mono text-xs tracking-[0.2em] text-olive uppercase">
            How It Works
          </p>
          <h2 className="text-4xl leading-[1.06] font-semibold tracking-tight text-charcoal sm:text-5xl lg:text-6xl">
            Your journey into
            <br />
            virtual shopping.
          </h2>
        </motion.div>

        <div className="grid grid-cols-1 gap-px bg-charcoal/12 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            const isHighlighted = hoveredIndex === index;
            return (
              <motion.div
                key={step.number}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: 0.65,
                  delay: index * 0.08,
                  ease: [0.22, 1, 0.36, 1],
                }}
                whileHover={{ y: -4 }}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
                className={`relative flex flex-col justify-between p-8 transition-colors duration-300 lg:min-h-[300px] lg:p-10 ${
                  isHighlighted ? "bg-beige/85" : "bg-cream"
                }`}
              >
                {isHighlighted && (
                  <motion.span
                    layoutId="how-it-works-top-bar"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    className="absolute top-0 right-0 left-0 h-[3px] bg-forest"
                  />
                )}

                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-medium tracking-[0.16em] text-forest">
                    {step.number}
                  </span>
                  <span
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-all duration-300 ${
                      isHighlighted
                        ? "scale-110 bg-forest text-cream"
                        : "bg-beige text-charcoal"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>

                <div className="mt-12">
                  <h3 className="text-2xl font-medium tracking-tight text-charcoal">
                    {step.number} — {step.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-stone">
                    {step.description}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
