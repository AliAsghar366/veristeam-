import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Sora } from "next/font/google";
import "@/styles/globals.css";
import { Providers } from "@/components/Providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const sora = Sora({ subsets: ["latin"], variable: "--font-sora" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "VeriStream — Autonomous agents. Instant payments. Verifiable trust.",
  description: "Pay as agents work. Trust what agents deliver.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${sora.variable} ${mono.variable}`}>
      <body><div className="scene" aria-hidden><span className="orb h-[420px] w-[420px] bg-indigo-600/50" style={{ top: "-8%", left: "55%" }} /><span className="orb h-[360px] w-[360px] bg-cyan-500/30" style={{ bottom: "-10%", left: "8%", animationDelay: "-8s" }} /><span className="orb h-[300px] w-[300px] bg-fuchsia-600/30" style={{ top: "40%", left: "-6%", animationDelay: "-14s" }} /></div><div className="grain" aria-hidden /><a href="#main" className="sr-only focus:not-sr-only">Skip to content</a><Providers>{children}</Providers></body>
    </html>
  );
}
