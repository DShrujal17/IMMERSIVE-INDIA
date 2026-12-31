"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, RefreshCw, Search, Store, X } from "lucide-react";
import type { ApiResult, ShopListResponse } from "@/lib/api/types";
import { ShopCard } from "./ShopCard";
import { PaginationControls } from "./PaginationControls";

const SHOPS_PER_PAGE = 6;

interface ShopDiscoveryProps {
  initialResult: ApiResult<ShopListResponse>;
}

type StatusFilter = "all" | "published" | "active";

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
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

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

  const filteredShops = useMemo(() => {
    if (!result.ok) return [];
    const normalized = query.trim().toLowerCase();

    return result.data.items.filter((shop) => {
      if (statusFilter === "published" && !shop.isPublished) return false;
      if (statusFilter === "active" && shop.isPublished) return false;

      if (!normalized) return true;
      const haystack = [
        shop.name,
        shop.description,
        shop.address?.city,
        shop.address?.state,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalized);
    });
  }, [result, query, statusFilter]);

  const hasShops = result.ok && result.data.items.length > 0;
  const totalPages = Math.max(1, Math.ceil(filteredShops.length / SHOPS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const paginatedShops = useMemo(() => {
    const start = (safePage - 1) * SHOPS_PER_PAGE;
    return filteredShops.slice(start, start + SHOPS_PER_PAGE);
  }, [filteredShops, safePage]);

  return (
    <section
      id="explore-shops"
      className="border-t border-charcoal/10 bg-cream py-24 lg:py-32"
    >
      <div className="mx-auto max-w-7xl px-6 lg:px-10">
        <div className="mb-12 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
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

        {hasShops && (
          <div className="mb-12 flex flex-col gap-4 border-y border-charcoal/10 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by store name or city..."
                aria-label="Search public stores"
                className="w-full rounded-full border border-charcoal/15 bg-beige/45 py-2.5 pr-9 pl-10 text-sm text-charcoal transition-colors placeholder:text-stone/70 focus:border-forest focus:bg-cream focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-stone hover:text-charcoal"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Filter stores by status"
              className="flex flex-wrap items-center gap-2"
            >
              {(
                [
                  { id: "all", label: "All Stores" },
                  { id: "published", label: "3D Published" },
                  { id: "active", label: "Profile Active" },
                ] as const
              ).map((tab) => {
                const isActive = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.id);
                      setPage(1);
                    }}
                    className={`relative rounded-full px-4 py-2 font-mono text-[11px] tracking-[0.12em] uppercase transition-colors ${
                      isActive
                        ? "text-cream"
                        : "border border-charcoal/15 bg-transparent text-stone hover:border-charcoal/35 hover:text-charcoal"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="landing-shop-filter-pill"
                        transition={{ type: "spring", stiffness: 360, damping: 30 }}
                        className="absolute inset-0 rounded-full bg-forest"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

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
        ) : filteredShops.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="border border-charcoal/12 bg-beige/40 px-8 py-14 text-center sm:px-12"
          >
            <p className="text-lg font-medium text-charcoal">
              No stores match your current filter
            </p>
            <p className="mt-2 text-sm text-stone">
              Try clearing your search term or switching back to all stores.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setStatusFilter("all");
              }}
              className="mt-6 inline-flex items-center gap-2 rounded-full border border-charcoal/20 px-6 py-2.5 text-xs font-semibold tracking-[0.14em] text-charcoal uppercase transition-colors hover:border-forest hover:text-forest"
            >
              Clear Filters
            </button>
          </motion.div>
        ) : (
          <>
            <motion.div
              layout
              className="grid grid-cols-1 gap-x-8 gap-y-12 md:grid-cols-2 lg:grid-cols-3"
            >
              <AnimatePresence mode="popLayout">
                {paginatedShops.map((shop, index) => (
                  <ShopCard key={shop.id} shop={shop} index={index} />
                ))}
              </AnimatePresence>
            </motion.div>

            <PaginationControls
              page={safePage}
              totalPages={totalPages}
              totalItems={filteredShops.length}
              pageSize={SHOPS_PER_PAGE}
              itemLabel="stores"
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </section>
  );
}
