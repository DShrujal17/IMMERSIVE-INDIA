import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/MotionProvider";
import { ScrollProgress } from "@/components/ScrollProgress";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Immersive India — Step Inside. Shop Beyond.",
  description:
    "Discover the shops around you in a whole new dimension. Explore real Indian stores through immersive 3D experiences and discover products like never before.",
  openGraph: {
    title: "Immersive India — Step Inside. Shop Beyond.",
    description:
      "Explore real physical stores through immersive digital experiences and interactive product discovery.",
    type: "website",
    locale: "en_IN",
    siteName: "Immersive India",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-cream text-charcoal antialiased">
        <MotionProvider>
          <ScrollProgress />
          {children}
        </MotionProvider>
      </body>
    </html>
  );
}
