"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Box, Compass, Maximize2, Minimize2, PackageCheck, Search, ShoppingBag } from "lucide-react";
import type {
  HotspotItemResponse,
  SceneHotspotsResponse,
  ShopSceneResponse,
} from "@/lib/api/types";
import { getShopPhotoProxyUrl } from "@/lib/api/shops";
import { useShopkeeperStore } from "@/lib/store/useShopkeeperStore";

const Customer3dShopCanvas = dynamic(() => import("./Customer3dShopCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-sand/40 font-mono text-xs text-stone">
      Loading 3D Virtual Shop...
    </div>
  ),
});

export function Customer3dShop({
  shopId,
  shopName,
}: {
  shopId: string;
  shopName: string;
}) {
  const [scene, setScene] = useState<ShopSceneResponse | null>(null);
  const [hotspots, setHotspots] = useState<HotspotItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [showNavMesh, setShowNavMesh] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  async function toggleFullscreen() {
    const el = viewportRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  }

  const spawnPoint: [number, number, number] = useMemo(() => {
    const sp = scene?.metadata?.spawnPoint;
    if (Array.isArray(sp) && sp.length >= 3) {
      return [Number(sp[0]), 1.65, Number(sp[2])];
    }
    const es = scene?.metadata?.entranceSpawn as Record<string, unknown> | undefined;
    if (es && typeof es.x === "number" && typeof es.z === "number") {
      return [es.x, 1.65, es.z];
    }
    return [0, 1.65, 3.2];
  }, [scene]);

  const phase = useShopkeeperStore((s) => s.phase);
  const statusMessage = useShopkeeperStore((s) => s.statusMessage);
  const errorMessage = useShopkeeperStore((s) => s.errorMessage);
  const counterItems = useShopkeeperStore((s) => s.counterItems);
  const initializeScene = useShopkeeperStore((s) => s.initializeScene);
  const requestProductByName = useShopkeeperStore((s) => s.requestProductByName);
  const reset = useShopkeeperStore((s) => s.reset);

  useEffect(() => {
    let cancelled = false;
    reset();
    setLoading(true);
    (async () => {
      try {
        const sceneRes = await fetch(
          `/api/shops/${encodeURIComponent(shopId)}/scenes`,
          { cache: "no-store" }
        );
        if (!sceneRes.ok || cancelled) return;
        const sceneData = (await sceneRes.json()) as ShopSceneResponse;
        if (cancelled) return;
        setScene(sceneData);
        initializeScene(sceneData.metadata ?? {});

        const hsRes = await fetch(
          `/api/scenes/${encodeURIComponent(sceneData.sceneId)}/hotspots?version=${sceneData.activeVersion}`,
          { cache: "no-store" }
        );
        if (hsRes.ok && !cancelled) {
          const hsData = (await hsRes.json()) as SceneHotspotsResponse;
          setHotspots(hsData.items);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shopId, initializeScene, reset]);

  function handleFetchProduct(e: React.FormEvent) {
    e.preventDefault();
    requestProductByName(query, hotspots);
  }

  if (loading) {
    return (
      <div className="mt-12 h-[520px] animate-pulse border border-charcoal/12 bg-beige/40" />
    );
  }

  if (!scene) {
    return null;
  }

  return (
    <section className="mt-14 border-t border-charcoal/12 pt-12">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.18em] text-olive uppercase">
            Interactive 3D Storefront
          </p>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-charcoal sm:text-3xl">
            <Box className="h-6 w-6 text-forest" />
            Explore {shopName} in 3D
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-2 rounded-full bg-forest px-4 py-2 font-mono text-xs tracking-[0.1em] text-cream uppercase transition-colors hover:bg-forest-dark"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" /> Exit Full Screen
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" /> Full Screen
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowNavMesh((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono text-xs tracking-[0.1em] uppercase transition-colors ${
              showNavMesh
                ? "bg-charcoal text-cream"
                : "border border-charcoal/20 bg-cream text-charcoal hover:border-forest hover:text-forest"
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            {showNavMesh ? "Hide NavMesh" : "Show NavMesh"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div
            ref={viewportRef}
            className={`relative w-full overflow-hidden border border-charcoal/15 bg-cream ${
              isFullscreen ? "h-screen w-screen border-0" : "h-[560px]"
            }`}
          >
            <Customer3dShopCanvas
              shopModelUrl={getShopPhotoProxyUrl(scene.modelAssetId)}
              hotspots={hotspots}
              spawnPoint={spawnPoint}
              showNavMesh={showNavMesh}
            />

            {/* Controls Hint + Fullscreen HUD */}
            <div className="pointer-events-none absolute top-3 left-3 rounded-full bg-charcoal/75 px-3.5 py-1.5 font-mono text-[11px] text-cream backdrop-blur-xs">
              WASD / Arrows to walk · Drag or double-click mouse to look · Esc to unlock
            </div>

            {isFullscreen && (
              <div className="absolute top-3 right-3 flex items-center gap-2">
                <form onSubmit={handleFetchProduct} className="flex items-center gap-1.5 rounded-full bg-cream/95 p-1 shadow-md">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Fetch product (e.g. Salt)"
                    className="w-44 bg-transparent px-3 py-1 text-xs text-charcoal focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={phase !== "idle"}
                    className="rounded-full bg-forest px-3.5 py-1.5 font-mono text-[10px] font-semibold text-cream uppercase disabled:opacity-50"
                  >
                    {phase === "idle" ? "Fetch" : "Busy"}
                  </button>
                </form>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center gap-1.5 rounded-full bg-charcoal/85 px-3.5 py-2 font-mono text-[10px] text-cream uppercase hover:bg-charcoal"
                >
                  <Minimize2 className="h-3.5 w-3.5" /> Exit
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Temporary Testing Interface for Shopkeeper Navigation */}
        <div className="space-y-5 lg:col-span-4">
          <div className="border border-charcoal/12 bg-beige/45 p-5">
            <p className="font-mono text-[11px] tracking-[0.14em] text-olive uppercase">
              Shopkeeper Navigation Test
            </p>
            <h3 className="mt-1 text-lg font-semibold text-charcoal">
              Ask Shopkeeper to Fetch
            </h3>
            <p className="mt-1 text-xs text-stone">
              Enter a product placed on a 3D shelf (e.g., <code className="font-mono text-charcoal">Salt</code>) and watch the shopkeeper navigate around obstacles, pick it up, and place it on the counter.
            </p>

            <form onSubmit={handleFetchProduct} className="mt-4 space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Enter product name (e.g., Salt)"
                  className="w-full border border-charcoal/15 bg-cream py-2.5 pr-3 pl-9 text-sm text-charcoal focus:border-forest focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={phase !== "idle"}
                className="w-full rounded-full bg-forest px-5 py-2.5 text-xs font-semibold tracking-[0.14em] text-cream uppercase transition-colors hover:bg-forest-dark disabled:opacity-50"
              >
                {phase === "idle" ? "Fetch Product" : "Shopkeeper Busy..."}
              </button>
            </form>

            {/* Status Indicator */}
            <div
              className={`mt-4 border p-3.5 text-xs ${
                errorMessage
                  ? "border-red-800/25 bg-red-950/5 text-red-900"
                  : "border-forest/25 bg-forest/10 text-forest"
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.12em] uppercase">
                <span>Status</span>
                <span className="rounded-full bg-cream/80 px-2 py-0.5 text-charcoal">
                  {phase.replace(/_/g, " ")}
                </span>
              </div>
              <p className="mt-1.5 font-medium">{statusMessage}</p>
            </div>
          </div>

          {/* Placed Counter Items */}
          <div className="border border-charcoal/12 bg-beige/45 p-5">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-charcoal">
              <ShoppingBag className="h-4 w-4 text-forest" />
              Items on Counter ({counterItems.length})
            </h4>
            {counterItems.length === 0 ? (
              <p className="mt-2 text-xs text-stone">
                No items placed on the counter yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {counterItems.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-center justify-between border border-charcoal/10 bg-cream px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-charcoal">
                      <PackageCheck className="h-3.5 w-3.5 text-forest" />
                      {item.product.name}
                    </span>
                    <span className="font-mono text-stone">₹{item.product.price}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
