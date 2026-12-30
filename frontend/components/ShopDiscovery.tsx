"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, RefreshCw, Store } from "lucide-react";
import type { ApiResult, ShopListResponse } from "@/lib/api/types";
import { ShopCard } from "./ShopCard";

interface ShopDiscoveryProps {
  initialResult: ApiResult<ShopListResponse>;
}

function ShopSkeletonGrid() {
  return (
    <div
      aria-label="Loading virtual shops"
      className="grid grid-cols-1 gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3"
    >
      {[0, 1, 2].map((item) => (
        <div key={item} className="animate-pulse border-b border-charcoal/10 pb-8">
          <div className="aspect-[4/3] w-full bg-beige" />
          <div className="mt-6 h-7 w-2/3 bg-beige" />
          <div className="mt-3 h-4 w-full bg-beige/80" />
          <div className="mt-2 h-4 w-4/5 bg-beige/80" />
          <div className="mt-6 flex justify-between">
            <div className="h-3.5 w-1/3 bg-beige/70" />
            <div className="h-3.5 w-16 bg-beige/70" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ShopDiscovery({ initialResult }: ShopDiscoveryProps) {
  const [result, setResult] = useState<ApiResult<ShopListResponse>>(initialResult);
  const [isLoading, setIsLoading] = useState(false);

  async function handleRetry() {
    setIsLoading(true);
    try {
      const response = await fetch("/api/shops", { cache: "no-store" });
      const payload = await response.json();

      if (!response.ok) {
        setResult({
          ok: false,
          error: payload?.error ?? {
            code: "BACKEND_UNAVAILABLE",
            message: "Unable to load shops from the backend service.",
            status: response.status,
          },
        });
        return;
      }

      setResult({ ok: true, data: payload as ShopListResponse });
    } catch {
      setResult({
        ok: false,
        error: {
          code: "BACKEND_UNAVAILABLE",
          message:
            "Unable to reach the Immersive India backend service. Please try again.",
          status: 503,
        },
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section
      id="explore-shops"
      className="border-t border-charcoal/10 bg-cream py-24 lg:py-32"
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
              Live Store Directory
            </p>
            <h2 className="text-4xl leading-[1.06] font-semibold tracking-tight text-charcoal sm:text-5xl lg:text-6xl">
              Your favourite stores.
              <br />A new way to explore.
            </h2>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-start gap-4 lg:col-span-5 lg:items-end lg:text-right"
          >
            <p className="max-w-md text-base leading-relaxed text-stone">
              Step into real shops and discover their products through immersive
              digital experiences.
            </p>
            <button
              type="button"
              onClick={handleRetry}
              disabled={isLoading}
              className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.14em] text-forest uppercase transition-opacity hover:opacity-75 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{isLoading ? "Refreshing..." : "Refresh Directory"}</span>
            </button>
          </motion.div>
        </div>

        {isLoading ? (
          <ShopSkeletonGrid />
        ) : !result.ok ? (
          <div
            role="alert"
            className="border border-charcoal/12 bg-beige/55 px-8 py-14 text-center sm:px-12"
          >
            <div className="mx-auto flex max-w-lg flex-col items-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-charcoal/5 text-charcoal">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-xl font-medium text-charcoal">
                Store directory is currently unavailable
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-stone">
                {result.error.message}
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="mt-7 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Connection</span>
              </button>
            </div>
          </div>
        ) : result.data.items.length === 0 ? (
          <div className="border border-charcoal/12 bg-beige/40 px-8 py-16 text-center sm:px-12">
            <div className="mx-auto flex max-w-lg flex-col items-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-forest/10 text-forest">
                <Store className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-xl font-medium text-charcoal">
                No public shops are listed yet
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-stone">
                Approved and publicly visible stores will appear here as soon as
                they are onboarded on Immersive India.
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="mt-7 inline-flex items-center gap-2 rounded-full border border-charcoal/20 px-6 py-3 text-xs font-semibold tracking-[0.14em] text-charcoal uppercase transition-colors hover:border-forest hover:text-forest"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Check Again</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {result.data.items.map((shop, index) => (
              <ShopCard key={shop.id} shop={shop} index={index} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
