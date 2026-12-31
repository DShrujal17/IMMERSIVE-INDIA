import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Manage3dShopEditor } from "@/components/three/Manage3dShopEditor";
import { getCurrentUser } from "@/lib/api/auth";
import { getAccessToken } from "@/lib/api/proxy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manage 3D Shop — Immersive India",
  description: "Place products on 3D shelves, generate 3D product models, and manage stock.",
};

export default async function Manage3dShopPage({
  params,
}: {
  params: Promise<{ shopId: string }>;
}) {
  const token = await getAccessToken();
  if (!token) redirect("/login");

  const authResult = await getCurrentUser(token);
  if (!authResult.ok) redirect("/login");
  if (authResult.data.role !== "Owner") redirect("/dashboard");

  const { shopId } = await params;

  return (
    <>
      <Navbar variant="solid" />
      <main className="min-h-screen bg-cream pt-28 pb-24 text-charcoal lg:pt-36">
        <div className="mx-auto max-w-7xl px-6 lg:px-10">
          <div className="mb-8 border-b border-charcoal/12 pb-6">
            <p className="font-mono text-xs tracking-[0.2em] text-olive uppercase">
              Owner 3D Shelf Studio
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">
              Manage 3D Shop
            </h1>
            <p className="mt-2 text-sm text-stone">
              Double-click any (+) shelf placeholder or existing product to add, update, or remove 3D products.
            </p>
          </div>

          <Manage3dShopEditor shopId={shopId} />
        </div>
      </main>
      <Footer />
    </>
  );
}
