import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { AddShopForm } from "@/components/dashboard/AddShopForm";
import { getCurrentUser } from "@/lib/api/auth";
import { getAccessToken } from "@/lib/api/proxy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Add Your Shop — Immersive India",
  description: "Upload storefront photos and submit your shop for 3D onboarding.",
};

export default async function AddShopPage({
  searchParams,
}: {
  searchParams: Promise<{ resubmit?: string }>;
}) {
  const token = await getAccessToken();
  if (!token) {
    redirect("/login");
  }

  const authResult = await getCurrentUser(token);
  if (!authResult.ok) {
    redirect("/login");
  }

  if (authResult.data.role !== "Owner") {
    redirect("/dashboard");
  }

  const { resubmit } = await searchParams;

  return (
    <>
      <Navbar variant="solid" />
      <main className="min-h-screen bg-cream pt-28 pb-24 text-charcoal lg:pt-36">
        <div className="mx-auto max-w-4xl px-6 lg:px-10">
          <div className="mb-8 border-b border-charcoal/12 pb-6">
            <p className="font-mono text-xs tracking-[0.2em] text-olive uppercase">
              Owner Onboarding
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">
              {resubmit ? "Update & Resubmit Your Shop" : "Add Your Shop"}
            </h1>
            <p className="mt-2 text-sm text-stone">
              Upload clear storefront photos so our team can review and build your 3D shop.
            </p>
          </div>

          <AddShopForm resubmitRequestId={resubmit} />
        </div>
      </main>
      <Footer />
    </>
  );
}
