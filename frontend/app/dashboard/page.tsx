import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CustomerDashboard } from "@/components/dashboard/CustomerDashboard";
import { OwnerDashboard } from "@/components/dashboard/OwnerDashboard";
import { AdminDashboard } from "@/components/dashboard/AdminDashboard";
import { getCurrentUser } from "@/lib/api/auth";
import { getAccessToken } from "@/lib/api/proxy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard — Immersive India",
  description:
    "Role-based workspace for Customers, Store Owners, and Administrators on Immersive India.",
};

export default async function DashboardPage() {
  const token = await getAccessToken();
  if (!token) {
    redirect("/login");
  }

  const authResult = await getCurrentUser(token);
  if (!authResult.ok) {
    redirect("/login");
  }

  const user = authResult.data;

  const roleSubtitle =
    user.role === "Admin"
      ? "Review pending shop requests, inspect submitted storefront photos, and manage pilot approval."
      : user.role === "Owner"
        ? "Upload storefront photographs, submit shop requests, and manage your store's product catalogue."
        : "Search active stores, explore storefronts, and browse live product catalogues.";

  return (
    <>
      <Navbar variant="solid" />
      <main className="min-h-screen bg-cream pt-28 pb-24 text-charcoal lg:pt-36">
        <div className="mx-auto max-w-7xl px-6 lg:px-10">
          <div className="mb-10 flex flex-col justify-between gap-4 border-b border-charcoal/12 pb-8 sm:flex-row sm:items-end">
            <div>
              <p className="font-mono text-xs tracking-[0.2em] text-olive uppercase">
                {user.role} Workspace
              </p>
              <h1 className="mt-2 text-4xl font-semibold tracking-tight text-charcoal sm:text-5xl">
                Welcome, {user.fullName}.
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone">
                {roleSubtitle}
              </p>
            </div>

            <span className="inline-flex w-fit items-center rounded-full bg-forest px-4 py-1.5 font-mono text-xs tracking-[0.14em] text-cream uppercase">
              Role: {user.role}
            </span>
          </div>

          {user.role === "Admin" ? (
            <AdminDashboard />
          ) : user.role === "Owner" ? (
            <OwnerDashboard />
          ) : (
            <CustomerDashboard />
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
