"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import { ArrowUpRight, MapPin, Store } from "lucide-react";
import type { PublicShop } from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";

interface ShopCardProps {
  shop: PublicShop;
  index: number;
}

function formatLocation(shop: PublicShop): string {
  const parts = [
    shop.address?.city,
    shop.address?.state,
    shop.address?.country,
  ]
    .map((part) => part?.trim())
    .filter(Boolean);
  return parts.join(", ");
}

export function ShopCard({ shop, index }: ShopCardProps) {
  const [imageError, setImageError] = useState(false);
  const primaryAssetId = shop.photoAssetIds?.[0];
  const photoUrl = primaryAssetId ? getShopPhotoProxyUrl(primaryAssetId) : null;
  const locationText = formatLocation(shop);

  return (
    <motion.article
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{
        duration: 0.65,
        delay: Math.min(index * 0.08, 0.32),
        ease: [0.22, 1, 0.36, 1],
      }}
      className="group"
    >
      <Link
        href={`/shops/${encodeURIComponent(shop.id)}`}
        className="flex h-full flex-col justify-between border-b border-charcoal/12 pb-8 transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
      >
        <div>
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-beige">
            {photoUrl && !imageError ? (
              <Image
                src={photoUrl}
                alt={`${shop.name} storefront photograph`}
                fill
                unoptimized
                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                onError={() => setImageError(true)}
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-beige/80 px-6 text-center text-stone">
                <Store className="h-7 w-7 opacity-60" aria-hidden="true" />
                <span className="font-mono text-[11px] tracking-[0.16em] uppercase">
                  Storefront Photo Pending
                </span>
              </div>
            )}

            <div className="absolute top-4 left-4">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.12em] uppercase backdrop-blur-md ${
                  shop.isPublished
                    ? "bg-forest/90 text-cream"
                    : "bg-cream/90 text-charcoal"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    shop.isPublished ? "bg-cream" : "bg-olive"
                  }`}
                />
                {shop.isPublished ? "3D Published" : "Profile Active"}
              </span>
            </div>
          </div>

          <div className="mt-6">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-2xl font-medium tracking-tight text-charcoal transition-colors group-hover:text-forest">
                {shop.name}
              </h3>
              <span className="mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-charcoal/15 text-charcoal transition-all duration-300 group-hover:border-forest group-hover:bg-forest group-hover:text-cream">
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>

            {shop.description && (
              <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-stone">
                {shop.description}
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-4 pt-2 text-xs text-stone">
          {locationText ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-olive" aria-hidden="true" />
              <span>{locationText}</span>
            </span>
          ) : (
            <span className="font-mono tracking-wider uppercase">
              Verified Storefront
            </span>
          )}

          <span className="font-mono text-[11px] font-medium tracking-[0.14em] text-forest uppercase transition-transform duration-300 group-hover:translate-x-0.5">
            Explore
          </span>
        </div>
      </Link>
    </motion.article>
  );
}
