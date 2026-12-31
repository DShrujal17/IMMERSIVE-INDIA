"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowUpRight,
  MapPin,
  RefreshCw,
  Search,
  Store,
  X,
} from "lucide-react";
import type { ApiError, PublicShop, ShopListResponse } from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";
import { ProductCatalogue } from "@/components/ProductCatalogue";
import { PaginationControls } from "@/components/PaginationControls";

const SHOPS_PER_PAGE = 6;

type StatusFilter = "all" | "published" | "active";

export function CustomerDashboard() {
  const [shops, setShops] = useState<PublicShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [selectedShop, setSelectedShop] = useState<PublicShop | null>(null);

  async function loadShops() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/shops", { cache: "no-store" });
      const payload = (await response.json()) as ShopListResponse & {
        error?: ApiError;
      };

      if (!response.ok) {
        setError(payload?.error?.message ?? "Unable to load public shops.");
        setShops([]);
        return;
      }

      setShops(payload.items);
      if (payload.items.length > 0) {
        setSelectedShop((prev) =>
          prev
            ? payload.items.find((s) => s.id === prev.id) ?? payload.items[0]
            : payload.items[0]
        );
      } else {
        setSelectedShop(null);
      }
    } catch {
      setError("Unable to reach the Immersive India backend service.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadShops();
  }, []);

  const filteredShops = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return shops.filter((shop) => {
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
  }, [shops, query, statusFilter]);

  const publishedCount = useMemo(
    () => shops.filter((s) => s.isPublished).length,
    [shops]
  );

  const totalPages = Math.max(1, Math.ceil(filteredShops.length / SHOPS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const paginatedShops = useMemo(() => {
    const start = (safePage - 1) * SHOPS_PER_PAGE;
    return filteredShops.slice(start, start + SHOPS_PER_PAGE);
  }, [filteredShops, safePage]);

  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: "Active Storefronts", value: String(shops.length) },
          { label: "3D Published", value: String(publishedCount) },
          { label: "Matching Filter", value: String(filteredShops.length) },
        ].map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: i * 0.06 }}
            className="border border-charcoal/12 bg-beige/45 px-5 py-4"
          >
            <p className="font-mono text-[11px] tracking-[0.14em] text-stone uppercase">
              {stat.label}
            </p>
            <p className="mt-1.5 text-2xl font-semibold tracking-tight text-charcoal">
              {stat.value}
            </p>
          </motion.div>
        ))}
      </div>

      <div className="flex flex-col gap-4 border-y border-charcoal/12 py-5 sm:flex-row sm:items-center sm:justify-between">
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
            placeholder="Search stores by name or city..."
            aria-label="Search stores"
            className="w-full rounded-full border border-charcoal/15 bg-beige/45 py-2.5 pr-9 pl-10 text-sm text-charcoal placeholder:text-stone/70 focus:border-forest focus:bg-cream focus:outline-none"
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

        <div className="flex flex-wrap items-center gap-2">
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
                    : "border border-charcoal/15 text-stone hover:border-charcoal/35 hover:text-charcoal"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="customer-filter-pill"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-full bg-forest"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={loadShops}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-charcoal/15 px-4 py-2 font-mono text-[11px] tracking-[0.12em] text-forest uppercase hover:border-forest disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="animate-pulse border border-charcoal/10 bg-beige/45 p-5"
            >
              <div className="aspect-[16/10] bg-sand" />
              <div className="mt-4 h-6 w-2/3 bg-sand" />
              <div className="mt-2 h-4 w-full bg-sand/70" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex items-start gap-3 border border-red-800/25 bg-red-950/5 p-6 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : filteredShops.length === 0 ? (
        <div className="border border-charcoal/12 bg-beige/40 px-8 py-14 text-center">
          <Store
            className="mx-auto h-7 w-7 text-stone opacity-70"
            aria-hidden="true"
          />
          <p className="mt-4 text-lg font-medium text-charcoal">
            No matching stores found
          </p>
          <p className="mt-1 text-sm text-stone">
            Try clearing your search or checking back once a pilot store is
            approved.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {paginatedShops.map((shop, idx) => {
            const isSelected = selectedShop?.id === shop.id;
            const photoId = shop.photoAssetIds?.[0];
            return (
              <motion.div
                key={shop.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.35, delay: idx * 0.05 }}
                className={`flex flex-col justify-between border transition-all duration-300 ${
                  isSelected
                    ? "border-forest bg-beige/75 shadow-sm"
                    : "border-charcoal/12 bg-beige/35 hover:border-charcoal/30"
                }`}
              >
                <div>
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-sand">
                    {photoId ? (
                      <Image
                        src={getShopPhotoProxyUrl(photoId)}
                        alt={`${shop.name} storefront`}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-stone">
                        <Store className="h-7 w-7 opacity-50" />
                      </div>
                    )}
                    <span
                      className={`absolute top-3 left-3 rounded-full px-3 py-1 font-mono text-[10px] tracking-[0.12em] uppercase ${
                        shop.isPublished
                          ? "bg-forest text-cream"
                          : "bg-cream/90 text-charcoal"
                      }`}
                    >
                      {shop.isPublished ? "3D Published" : "Profile Active"}
                    </span>
                  </div>

                  <div className="p-5">
                    <h3 className="text-xl font-semibold tracking-tight text-charcoal">
                      {shop.name}
                    </h3>
                    <p className="mt-2 line-clamp-2 text-sm text-stone">
                      {shop.description}
                    </p>
                    <p className="mt-3 inline-flex items-center gap-1.5 font-mono text-xs text-stone">
                      <MapPin className="h-3.5 w-3.5 text-olive" />
                      <span>
                        {[shop.address?.city, shop.address?.state]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-charcoal/10 px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => setSelectedShop(shop)}
                    className={`rounded-full px-4 py-2 font-mono text-[11px] font-semibold tracking-[0.12em] uppercase transition-colors ${
                      isSelected
                        ? "bg-forest text-cream"
                        : "border border-charcoal/20 text-charcoal hover:border-forest hover:text-forest"
                    }`}
                  >
                    {isSelected ? "Viewing Catalogue" : "Browse Catalogue"}
                  </button>
                  <Link
                    href={`/shops/${encodeURIComponent(shop.id)}`}
                    className="inline-flex items-center gap-1 font-mono text-[11px] tracking-[0.12em] text-forest uppercase hover:underline"
                  >
                    <span>Profile</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </motion.div>
            );
          })}
          </div>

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

      {selectedShop && (
        <ProductCatalogue
          shopId={selectedShop.id}
          shopName={selectedShop.name}
        />
      )}
    </div>
  );
}
