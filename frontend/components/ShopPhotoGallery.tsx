"use client";

import { useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Maximize2, Store, X } from "lucide-react";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";

interface ShopPhotoGalleryProps {
  shopName: string;
  photoAssetIds: string[];
}

export function ShopPhotoGallery({
  shopName,
  photoAssetIds,
}: ShopPhotoGalleryProps) {
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  if (!photoAssetIds || photoAssetIds.length === 0) {
    return (
      <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-3 bg-beige text-stone">
        <Store className="h-8 w-8 opacity-60" aria-hidden="true" />
        <span className="font-mono text-xs tracking-[0.16em] uppercase">
          No Approved Storefront Photographs
        </span>
      </div>
    );
  }

  function showPrev() {
    setLightboxIndex((prev) =>
      prev === null
        ? null
        : (prev - 1 + photoAssetIds.length) % photoAssetIds.length
    );
  }

  function showNext() {
    setLightboxIndex((prev) =>
      prev === null ? null : (prev + 1) % photoAssetIds.length
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {photoAssetIds.map((assetId, idx) => {
          const hasError = Boolean(failedIds[assetId]);
          return (
            <motion.div
              key={assetId}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: idx * 0.06 }}
              className={`group relative overflow-hidden bg-beige ${
                idx === 0 ? "aspect-[16/10] sm:col-span-2" : "aspect-[4/3]"
              }`}
            >
              {hasError ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-stone">
                  <Store className="h-6 w-6 opacity-60" aria-hidden="true" />
                  <span className="font-mono text-[11px] tracking-[0.14em] uppercase">
                    Photograph Unavailable
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  aria-label={`View ${shopName} photograph ${idx + 1} full size`}
                  className="relative h-full w-full cursor-zoom-in text-left"
                >
                  <Image
                    src={getShopPhotoProxyUrl(assetId)}
                    alt={`${shopName} approved storefront photograph ${idx + 1}`}
                    fill
                    unoptimized
                    sizes={
                      idx === 0
                        ? "(max-width: 1024px) 100vw, 66vw"
                        : "(max-width: 1024px) 50vw, 33vw"
                    }
                    onError={() =>
                      setFailedIds((prev) => ({ ...prev, [assetId]: true }))
                    }
                    className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  />
                  <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-charcoal/75 px-3 py-1.5 font-mono text-[10px] tracking-[0.12em] text-cream uppercase opacity-0 backdrop-blur-sm transition-opacity duration-300 group-hover:opacity-100">
                    <Maximize2 className="h-3 w-3" aria-hidden="true" />
                    <span>Expand</span>
                  </span>
                </button>
              )}
            </motion.div>
          );
        })}
      </div>

      <AnimatePresence>
        {lightboxIndex !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxIndex(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/85 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-4xl bg-charcoal"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden">
                <Image
                  src={getShopPhotoProxyUrl(photoAssetIds[lightboxIndex])}
                  alt={`${shopName} photograph ${lightboxIndex + 1}`}
                  fill
                  unoptimized
                  className="object-contain"
                />
              </div>

              <div className="flex items-center justify-between border-t border-cream/15 px-5 py-3 text-cream">
                <span className="font-mono text-xs tracking-[0.14em] text-beige/80 uppercase">
                  {shopName} · Photo {lightboxIndex + 1} of{" "}
                  {photoAssetIds.length}
                </span>

                <div className="flex items-center gap-2">
                  {photoAssetIds.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={showPrev}
                        aria-label="Previous photo"
                        className="rounded-full border border-cream/25 p-2 hover:bg-cream/10"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={showNext}
                        aria-label="Next photo"
                        className="rounded-full border border-cream/25 p-2 hover:bg-cream/10"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(null)}
                    aria-label="Close lightbox"
                    className="rounded-full border border-cream/25 p-2 hover:bg-cream/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
