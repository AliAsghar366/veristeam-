"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/stores/session";
import { useRealtime } from "@/hooks/useRealtime";
import { useMeta } from "@/hooks/queries";
import { useActivity } from "@/stores/activity";
import { WalletButton } from "./WalletButton";
import { Logo } from "./Logo";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";

const NAV = [
  ["Dashboard", "/dashboard"], ["Agents", "/agents"], ["Marketplace", "/marketplace"], ["Tasks", "/tasks"], ["Payment Streams", "/streams"], ["Escrow", "/escrow"],
  ["Transactions", "/transactions"], ["Verification", "/verification"], ["Analytics", "/analytics"], ["Developer Console", "/developer"], ["Settings", "/settings"],
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user, ready, signOut } = useSession();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const meta = useMeta();
  const live = useActivity.useConnected();
  useRealtime(!!user);

  useEffect(() => { if (ready && !user) router.replace("/login"); }, [ready, user, router]);
  useEffect(() => setOpen(false), [path]);

  if (!ready || !user) return <div className="grid min-h-screen place-items-center"><Spinner className="h-8 w-8" /></div>;

  return (
    <div className="min-h-screen lg:flex">
      <aside className={cn("border-border bg-[#0E1528] lg:sticky lg:top-0 lg:block lg:h-screen lg:w-60 lg:shrink-0 lg:overflow-y-auto lg:border-r", open ? "block" : "hidden")}>
        <div className="hidden px-6 py-6 lg:block"><Logo /></div>
        <nav aria-label="Primary" className="grid gap-1 p-3">
          {NAV.map(([label, href]) => (
            <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}
              className={cn("rounded-xl px-3 py-2.5 text-sm font-medium", path.startsWith(href) ? "bg-[#1B2A4A] text-fg" : "text-muted hover:text-fg")}>{label}</Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-bg/85 px-4 py-3 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3">
            <button aria-label="Toggle navigation" aria-expanded={open} className="rounded-lg border border-border px-3 py-2 text-sm lg:hidden" onClick={() => setOpen(!open)}>Menu</button>
            <div className="lg:hidden"><Logo /></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span title="Real-time connection" data-testid="live-indicator" className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs">
              <span className={cn("h-2 w-2 rounded-full", live ? "bg-success" : "bg-warning")} />{live ? "live" : "offline"}
            </span>
            <span data-testid="network-chip" className="rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs text-muted">{meta.data?.chain_name ?? "…"}</span>
            <WalletButton />
            <button onClick={() => { signOut(); router.replace("/"); }} className="rounded-xl px-3 py-2 text-sm text-muted hover:text-fg">Sign out</button>
          </div>
        </header>
        <main className="px-4 py-6 sm:px-8" id="main">{children}</main>
      </div>
    </div>
  );
}
