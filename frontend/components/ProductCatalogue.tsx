"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Package,
  Search,
  Tag,
  X,
} from "lucide-react";
import type { ApiError, Product, ProductListResponse } from "@/lib/api/types";

interface ProductCatalogueProps {
  shopId: string;
  shopName: string;
}

export function ProductCatalogue({ shopId, shopName }: ProductCatalogueProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedCategory, setAppliedCategory] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [data, setData] = useState<ProductListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (appliedSearch) qs.set("search", appliedSearch);
      if (appliedCategory) qs.set("category", appliedCategory);
      qs.set("page", String(page));
      qs.set("pageSize", String(pageSize));

      const response = await fetch(
        `/api/shops/${encodeURIComponent(shopId)}/products?${qs.toString()}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as ProductListResponse & {
        error?: ApiError;
      };

      if (!response.ok) {
        setError(
          payload?.error?.message ?? "Unable to load this store's catalogue."
        );
        setData(null);
        return;
      }

      setData(payload);
    } catch {
      setError("Unable to reach the product catalogue service.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [shopId, appliedSearch, appliedCategory, page]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  async function openProductDetail(productId: string) {
    setDetailLoading(true);
    try {
      const response = await fetch(
        `/api/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`,
        { cache: "no-store" }
      );
      if (response.ok) {
        const product = (await response.json()) as Product;
        setSelectedProduct(product);
      }
    } finally {
      setDetailLoading(false);
    }
  }

  function handleFilterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
    setAppliedCategory(category.trim().toLowerCase());
  }

  function handleReset() {
    setSearch("");
    setCategory("");
    setAppliedSearch("");
    setAppliedCategory("");
    setPage(1);
  }

  return (
    <section className="mt-16 border-t border-charcoal/12 pt-14">
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div>
          <p className="font-mono text-xs tracking-[0.2em] text-olive uppercase">
            Authenticated Catalogue
          </p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">
            Products in {shopName}
          </h2>
        </div>

        <form
          onSubmit={handleFilterSubmit}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product name..."
              aria-label="Search product name"
              className="w-full border border-charcoal/15 bg-beige/45 py-2.5 pr-4 pl-10 text-sm text-charcoal placeholder:text-stone/70 focus:border-forest focus:bg-cream focus:outline-none sm:w-56"
            />
          </div>

          <div className="relative">
            <Tag
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone"
              aria-hidden="true"
            />
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category (e.g. grains)"
              aria-label="Filter by category"
              className="w-full border border-charcoal/15 bg-beige/45 py-2.5 pr-4 pl-10 text-sm text-charcoal placeholder:text-stone/70 focus:border-forest focus:bg-cream focus:outline-none sm:w-48"
            />
          </div>

          <button
            type="submit"
            className="rounded-full bg-forest px-5 py-2.5 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark"
          >
            Apply
          </button>

          {(appliedSearch || appliedCategory) && (
            <button
              type="button"
              onClick={handleReset}
              className="rounded-full border border-charcoal/20 px-4 py-2.5 text-xs font-semibold tracking-[0.12em] text-charcoal uppercase hover:border-forest hover:text-forest"
            >
              Reset
            </button>
          )}
        </form>
      </div>

      {loading ? (
        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="animate-pulse border border-charcoal/10 bg-beige/45 p-6"
            >
              <div className="h-4 w-24 bg-sand" />
              <div className="mt-4 h-6 w-2/3 bg-sand" />
              <div className="mt-3 h-4 w-full bg-sand/70" />
              <div className="mt-6 h-5 w-20 bg-sand" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="mt-10 flex items-start gap-3 border border-red-800/25 bg-red-950/5 p-6 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="mt-10 border border-charcoal/12 bg-beige/40 px-8 py-14 text-center">
          <Package
            className="mx-auto h-7 w-7 text-stone opacity-70"
            aria-hidden="true"
          />
          <p className="mt-4 text-lg font-medium text-charcoal">
            No products found
          </p>
          <p className="mt-1 text-sm text-stone">
            {appliedSearch || appliedCategory
              ? "Try adjusting your search term or category filter."
              : "This store has not added any catalogue items yet."}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((product, index) => (
              <motion.button
                key={product.id}
                type="button"
                onClick={() => openProductDetail(product.id)}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.45,
                  delay: Math.min(index * 0.04, 0.25),
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="group flex flex-col justify-between border border-charcoal/12 bg-beige/45 p-6 text-left transition-all duration-300 hover:border-forest hover:bg-beige/80"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] tracking-[0.12em] text-olive uppercase">
                      {product.category}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] tracking-[0.1em] uppercase ${
                        product.isAvailable
                          ? "bg-forest/12 text-forest"
                          : "bg-charcoal/10 text-stone"
                      }`}
                    >
                      {product.isAvailable ? "Available" : "Unavailable"}
                    </span>
                  </div>

                  <h3 className="mt-3 text-xl font-medium tracking-tight text-charcoal group-hover:text-forest">
                    {product.name}
                  </h3>
                  <p className="mt-1 font-mono text-xs text-stone">
                    {product.brand} · {product.packageSize}
                  </p>
                  <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-stone">
                    {product.description}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-charcoal/10 pt-4">
                  <span className="font-mono text-lg font-semibold text-charcoal">
                    ₹{product.price}
                  </span>
                  <span className="font-mono text-[11px] tracking-[0.14em] text-forest uppercase group-hover:underline">
                    View Details
                  </span>
                </div>
              </motion.button>
            ))}
          </div>

          {data.totalPages > 1 && (
            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-charcoal/10 pt-6">
              <p className="font-mono text-xs text-stone">
                Page {data.page} of {data.totalPages} ({data.totalCount} items)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-full border border-charcoal/20 px-4 py-2 text-xs font-semibold tracking-[0.12em] uppercase disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-charcoal/20 px-4 py-2 text-xs font-semibold tracking-[0.12em] uppercase disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <AnimatePresence>
        {(selectedProduct || detailLoading) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/60 p-4 backdrop-blur-sm"
            onClick={() => {
              if (!detailLoading) setSelectedProduct(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg border border-charcoal/15 bg-cream p-8 text-charcoal shadow-2xl"
            >
              {detailLoading && !selectedProduct ? (
                <p className="py-8 text-center font-mono text-xs tracking-wider text-stone uppercase">
                  Loading product details...
                </p>
              ) : (
                selectedProduct && (
                  <>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <span className="font-mono text-xs tracking-[0.14em] text-olive uppercase">
                          {selectedProduct.category}
                        </span>
                        <h3 className="mt-1 text-2xl font-semibold tracking-tight">
                          {selectedProduct.name}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedProduct(null)}
                        aria-label="Close product details"
                        className="rounded-full p-1.5 text-stone hover:bg-beige hover:text-charcoal"
                      >
                        <X className="h-5 w-5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <span className="font-mono text-2xl font-semibold text-forest">
                        ₹{selectedProduct.price}{" "}
                        <span className="text-xs font-normal text-stone">
                          {selectedProduct.currency}
                        </span>
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.12em] uppercase ${
                          selectedProduct.isAvailable
                            ? "bg-forest text-cream"
                            : "bg-beige text-stone"
                        }`}
                      >
                        {selectedProduct.isAvailable
                          ? "Available"
                          : "Currently Unavailable"}
                      </span>
                    </div>

                    <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-charcoal/10 py-4 text-sm">
                      <div>
                        <dt className="font-mono text-[11px] tracking-wider text-stone uppercase">
                          Brand
                        </dt>
                        <dd className="mt-1 font-medium">
                          {selectedProduct.brand}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-mono text-[11px] tracking-wider text-stone uppercase">
                          Package Size
                        </dt>
                        <dd className="mt-1 font-medium">
                          {selectedProduct.packageSize}
                        </dd>
                      </div>
                    </dl>

                    <p className="mt-5 text-sm leading-relaxed text-stone">
                      {selectedProduct.description}
                    </p>
                  </>
                )
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
