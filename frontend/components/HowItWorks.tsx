"use client";

import { motion } from "framer-motion";

const STEPS = [
  {
    number: "01",
    title: "Discover",
    description: "Browse available shops.",
  },
  {
    number: "02",
    title: "Enter",
    description: "Open a shop's virtual experience when it is published.",
  },
  {
    number: "03",
    title: "Explore",
    description: "Navigate through the store and discover products.",
  },
  {
    number: "04",
    title: "Connect",
    description:
      "View product details and discover the shopkeeper interaction experience when available.",
  },
];

export function HowItWorks() {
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
          {STEPS.map((step, index) => (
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
              className="flex flex-col justify-between bg-cream p-8 lg:min-h-[290px] lg:p-10"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-medium tracking-[0.16em] text-forest">
                  {step.number}
                </span>
                <span className="h-px w-8 bg-charcoal/20" aria-hidden="true" />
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
          ))}
        </div>
      </div>
    </section>
  );
}
