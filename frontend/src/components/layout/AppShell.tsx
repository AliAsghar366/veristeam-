"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Bot, LayoutDashboard, ListChecks, LogOut, Menu, Settings, ShieldCheck, Store, TerminalSquare, Vault, Waves, ArrowLeftRight, Wallet } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useSession } from "@/stores/session";
import { useRealtime } from "@/hooks/useRealtime";
import { useMeta } from "@/hooks/queries";
import { useActivity } from "@/stores/activity";
import { WalletButton } from "./WalletButton";
import { NotificationBell } from "./NotificationBell";
import { ChainGuard } from "./ChainGuard";
import { TxTray } from "./TxTray";
import { NetBadge } from "@/components/ui/extra";
import { WalletCard } from "./WalletCard";
import { Logo } from "./Logo";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

const NAV = [
  ["Dashboard", "/dashboard", LayoutDashboard], ["Agents", "/agents", Bot], ["Marketplace", "/marketplace", Store], ["Tasks", "/tasks", ListChecks],
  ["Payment Streams", "/streams", Waves], ["Escrow", "/escrow", Vault], ["Transactions", "/transactions", ArrowLeftRight], ["Verification", "/verification", ShieldCheck],
  ["Analytics", "/analytics", BarChart3], ["Developer Console", "/developer", TerminalSquare], ["Settings", "/settings", Settings],
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user, ready, signOut } = useSession();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const meta = useMeta();
  const live = useActivity.useConnected();
  useRealtime(!!user);

  useEffect(() => { if (ready && !user) router.replace("/login"); }, [ready, user, router]);
  useEffect(() => setOpen(false), [path]);

  if (!ready || !user) return <div className="grid min-h-screen place-items-center"><Spinner className="h-8 w-8" /></div>;

  return (
    <div className="min-h-screen lg:flex lg:gap-4 lg:p-4">
      <aside className={cn("glass glass-strong m-3 flex-col lg:sticky lg:top-4 lg:m-0 lg:flex lg:h-[calc(100vh-2rem)] lg:w-64 lg:shrink-0", open ? "flex" : "hidden")}>
        <div className="hidden px-6 pb-4 pt-6 lg:block"><Logo /></div>
        <div className="hairline mx-5 hidden lg:block" />
        <nav aria-label="Primary" className="grid flex-1 content-start gap-1 overflow-y-auto p-3">
          {NAV.map(([label, href, Icon]) => {
            const active = path.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={cn("group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition", active ? "bg-white/[.09] text-fg shadow-[inset_0_1px_0_rgba(255,255,255,.18)]" : "text-muted hover:bg-white/5 hover:text-fg")}>
                {active && <span className="absolute -left-3 top-2 h-6 w-1 rounded-r-full bg-gradient-to-b from-cyan to-violet" aria-hidden />}
                <Icon className={cn("h-[18px] w-[18px]", active ? "text-cyan" : "")} aria-hidden />{label}
              </Link>
            );
          })}
        </nav>
        <div className="p-3"><WalletCard /></div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="glass sticky top-3 z-30 mx-3 mt-3 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:top-4 lg:mx-0 lg:mt-0">
          <div className="flex items-center gap-3">
            <button aria-label="Toggle navigation" aria-expanded={open} className="glass-input flex items-center gap-2 rounded-xl px-3 py-2 text-sm lg:hidden" onClick={() => setOpen(!open)}><Menu className="h-4 w-4" aria-hidden />Menu</button>
            <div className="lg:hidden"><Logo /></div>
            <p className="hidden text-sm text-muted lg:block">Signed in as <span className="text-fg">{user.email}</span></p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span title="Real-time connection" data-testid="live-indicator" className="glass-input inline-flex items-center gap-2 rounded-xl px-3 py-2 font-mono text-xs">
              <span className={cn("h-2 w-2 rounded-full", live ? "bg-success shadow-[0_0_10px_#10B981]" : "bg-warning")} />{live ? "live" : "offline"}
            </span>
            <span data-testid="network-chip" className="glass-input rounded-xl px-3 py-2 font-mono text-xs text-muted">{meta.data?.chain_name ?? "..."}</span>
            <NetBadge />
            <WalletButton />
            <NotificationBell />
            <button onClick={() => { signOut(); router.replace("/"); }} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted transition hover:bg-white/5 hover:text-fg"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
          </div>
        </header>
        <ChainGuard />
        <main className="px-3 py-6 lg:px-2" id="main"><motion.div key={path} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: "easeOut" }}>{children}</motion.div></main>
      </div>
      <TxTray />
    </div>
  );
}
