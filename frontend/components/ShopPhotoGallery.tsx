"use client";

import { useState } from "react";
import Image from "next/image";
import { Store } from "lucide-react";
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

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {photoAssetIds.map((assetId, idx) => {
        const hasError = Boolean(failedIds[assetId]);
        return (
          <div
            key={assetId}
            className={`relative overflow-hidden bg-beige ${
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
                className="object-cover"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
