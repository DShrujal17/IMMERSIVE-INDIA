import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { ShopDiscovery } from "@/components/ShopDiscovery";
import { Experience } from "@/components/Experience";
import { HowItWorks } from "@/components/HowItWorks";
import { VisualShowcase } from "@/components/VisualShowcase";
import { FinalCTA } from "@/components/FinalCTA";
import { Footer } from "@/components/Footer";
import { getPublicShops } from "@/lib/api/shops";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const shopsResult = await getPublicShops();

  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <ShopDiscovery initialResult={shopsResult} />
        <Experience />
        <HowItWorks />
        <VisualShowcase />
        <FinalCTA />
      </main>
      <Footer />
    </>
  );
}
