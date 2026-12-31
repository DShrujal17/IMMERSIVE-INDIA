import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, AlertCircle, Box, Lock, MapPin } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ShopPhotoGallery } from "@/components/ShopPhotoGallery";
import { ProductCatalogue } from "@/components/ProductCatalogue";
import { Customer3dShop } from "@/components/three/Customer3dShop";
import { getCurrentUser } from "@/lib/api/auth";
import { getAccessToken } from "@/lib/api/proxy";
import { getPublicShopById } from "@/lib/api/shops";
import type { ShopAddress } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Store Profile — Immersive India",
  description:
    "View public store profile and virtual experience publication status on Immersive India.",
};

function formatFullAddress(address: ShopAddress): string[] {
  return [
    address.street,
    [address.city, address.state].filter(Boolean).join(", "),
    [address.postalCode, address.country].filter(Boolean).join(" — "),
  ]
    .map((line) => line?.trim())
    .filter(Boolean);
}

export default async function ShopDetailPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  const { shopId } = await params;
  const result = await getPublicShopById(shopId);
  const token = await getAccessToken();
  const authResult = token ? await getCurrentUser(token) : null;
  const authenticatedUser = authResult?.ok ? authResult.data : null;

  return (
    <>
      <Navbar variant="solid" />
      <main className="min-h-screen bg-cream pt-28 pb-24 text-charcoal lg:pt-36">
        <div className="mx-auto max-w-6xl px-6 lg:px-10">
          <Link
            href="/#explore-shops"
            className="inline-flex items-center gap-2 font-mono text-xs tracking-[0.14em] text-stone uppercase transition-colors hover:text-forest"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Virtual Shops</span>
          </Link>

          {!result.ok ? (
            <div className="mt-12 border border-charcoal/12 bg-beige/55 px-8 py-16 text-center sm:px-12">
              <div className="mx-auto flex max-w-lg flex-col items-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-charcoal/5 text-charcoal">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-5 font-mono text-xs tracking-[0.18em] text-stone uppercase">
                  {result.error.code === "INVALID_SHOP_ID"
                    ? "Invalid Identifier"
                    : result.error.code === "NOT_FOUND"
                      ? "Store Not Found"
                      : "Service Unavailable"}
                </p>
                <h1 className="mt-2 text-2xl font-semibold tracking-tight text-charcoal sm:text-3xl">
                  {result.error.code === "INVALID_SHOP_ID"
                    ? "The store ID format is invalid"
                    : result.error.code === "NOT_FOUND"
                      ? "This store is unavailable or not publicly visible"
                      : "Unable to load store details"}
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-stone">
                  {result.error.message}
                </p>
                <Link
                  href="/#explore-shops"
                  className="mt-8 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark"
                >
                  <span>Return to Store Directory</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
            <div className="mt-10 grid grid-cols-1 gap-12 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <ShopPhotoGallery
                  shopName={result.data.name}
                  photoAssetIds={result.data.photoAssetIds}
                />
              </div>

              <div className="flex flex-col justify-between gap-8 lg:col-span-5">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 font-mono text-[11px] tracking-[0.12em] uppercase ${
                        result.data.isPublished
                          ? "bg-forest text-cream"
                          : "border border-charcoal/15 bg-beige text-charcoal"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          result.data.isPublished ? "bg-cream" : "bg-olive"
                        }`}
                      />
                      {result.data.isPublished
                        ? "3D Experience Published"
                        : "3D Experience Not Yet Published"}
                    </span>
                  </div>

                  <h1 className="mt-6 text-4xl leading-tight font-semibold tracking-tight text-charcoal sm:text-5xl">
                    {result.data.name}
                  </h1>

                  {result.data.description && (
                    <p className="mt-5 text-base leading-relaxed text-stone">
                      {result.data.description}
                    </p>
                  )}

                  <div className="mt-8 border-t border-charcoal/10 pt-6">
                    <h2 className="flex items-center gap-2 font-mono text-xs tracking-[0.16em] text-stone uppercase">
                      <MapPin className="h-3.5 w-3.5 text-olive" aria-hidden="true" />
                      <span>Store Location</span>
                    </h2>
                    <div className="mt-3 space-y-1 text-sm text-charcoal">
                      {formatFullAddress(result.data.address).map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-4 border-t border-charcoal/10 pt-6">
                  <div className="border border-charcoal/12 bg-beige/60 p-6">
                    <div className="flex items-start gap-3">
                      <Box
                        className="mt-0.5 h-5 w-5 shrink-0 text-forest"
                        aria-hidden="true"
                      />
                      <div>
                        <h2 className="text-sm font-semibold text-charcoal">
                          3D Virtual Storefront Status
                        </h2>
                        <p className="mt-1.5 text-xs leading-relaxed text-stone">
                          {result.data.isPublished
                            ? "This store's 3D virtual storefront is live below. Explore the aisles and ask the virtual shopkeeper to fetch products to the counter."
                            : "The 3D experience for this store will become available only after the backend indicates that the store's virtual scenes have been published."}
                        </p>
                      </div>
                    </div>
                  </div>

                  {!authenticatedUser && (
                    <div className="border border-charcoal/10 bg-cream p-5">
                      <div className="flex items-start gap-3">
                        <Lock
                          className="mt-0.5 h-4 w-4 shrink-0 text-stone"
                          aria-hidden="true"
                        />
                        <div>
                          <h2 className="text-xs font-semibold tracking-wider text-charcoal uppercase">
                            Product Catalogue Access
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-stone">
                            Sign in with a Customer, Owner, or Admin account to
                            browse this store&apos;s live product catalogue.
                          </p>
                          <Link
                            href="/login"
                            className="mt-3 inline-flex items-center rounded-full bg-forest px-4 py-2 font-mono text-[11px] font-semibold tracking-[0.12em] text-cream uppercase transition-colors hover:bg-forest-dark"
                          >
                            Sign In to View Catalogue
                          </Link>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {result.data.isPublished && (
              <Customer3dShop
                shopId={result.data.id}
                shopName={result.data.name}
              />
            )}

            {authenticatedUser && (
              <ProductCatalogue
                shopId={result.data.id}
                shopName={result.data.name}
              />
            )}
          </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
