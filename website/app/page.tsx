import { AmbientField } from "@/components/AmbientField";
import { AppScreenshots } from "@/components/AppScreenshots";
import { CapabilityMarquee } from "@/components/CapabilityMarquee";
import { Features } from "@/components/Features";
import { Hero } from "@/components/Hero";
import { HowItWorks } from "@/components/HowItWorks";
import { Install } from "@/components/Install";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNav } from "@/components/SiteNav";
import { WhyInstall } from "@/components/WhyInstall";

export default function HomePage() {
  return (
    <div className="relative min-h-[100dvh]">
      <AmbientField />
      <div className="relative z-10">
        <SiteNav />
        <main>
          <Hero />
          <CapabilityMarquee />
          <AppScreenshots />
          <HowItWorks />
          <WhyInstall />
          <Features />
          <Install />
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}
