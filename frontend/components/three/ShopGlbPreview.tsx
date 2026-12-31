"use client";

import dynamic from "next/dynamic";

const ShopGlbCanvas = dynamic(() => import("./ShopGlbCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-sand/50 font-mono text-xs text-stone">
      Loading 3D preview...
    </div>
  ),
});

export function ShopGlbPreview({ modelUrl }: { modelUrl: string }) {
  return (
    <div className="h-[340px] w-full overflow-hidden border border-charcoal/15 bg-cream">
      <ShopGlbCanvas modelUrl={modelUrl} />
    </div>
  );
}
