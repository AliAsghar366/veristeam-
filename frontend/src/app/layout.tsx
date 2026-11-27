import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "@/styles/globals.css";
import { Providers } from "@/components/Providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "VeriStream — Autonomous agents. Instant payments. Verifiable trust.",
  description: "Pay as agents work. Trust what agents deliver.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body><a href="#main" className="sr-only focus:not-sr-only">Skip to content</a><Providers>{children}</Providers></body>
    </html>
  );
}
