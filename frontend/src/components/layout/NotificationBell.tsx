"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useNotifications } from "@/hooks/queries";
import { accountService } from "@/services";
import { timeAgo } from "@/lib/utils";

export function NotificationBell() {
  const q = useNotifications();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, []);
  const unread = q.data?.unread ?? 0;
  const href = (t: string, id: string) => t.startsWith("escrow") ? `/escrow/${id}` : t.startsWith("stream") ? "/streams" : t.startsWith("verification") ? "/verification" : t.startsWith("agent") ? `/agents/${id}` : "/transactions";
  return (
    <div className="relative" ref={ref}>
      <button aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)} className="glass-input relative grid h-10 w-10 place-items-center rounded-xl">
        <Bell className="h-4 w-4" aria-hidden />
        {unread > 0 && <span data-testid="unread-count" className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-gradient-to-br from-rose-500 to-violet-500 px-1 text-[10px] font-bold">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div role="region" aria-label="Notifications" className="glass glass-strong absolute right-0 top-12 z-50 w-[min(92vw,380px)] p-3">
          <div className="mb-2 flex items-center justify-between px-1"><p className="font-display text-sm font-semibold">Notifications</p>
            <button className="text-xs text-cyan disabled:opacity-40" disabled={!unread} onClick={async () => { await accountService.markRead(); qc.invalidateQueries({ queryKey: ["notifications"] }); }}>Mark all read</button></div>
          <ul className="grid max-h-80 gap-1 overflow-y-auto">
            {(q.data?.items ?? []).length === 0 && <li className="px-2 py-6 text-center text-sm text-muted">Nothing yet.</li>}
            {(q.data?.items ?? []).map((n) => (
              <li key={n.id}><Link href={href(n.type, n.resource_id)} onClick={() => setOpen(false)} className="flex items-start gap-3 rounded-xl px-2 py-2 text-sm transition hover:bg-white/5">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-cyan"}`} aria-label={n.read ? "read" : "unread"} />
                <span className="min-w-0"><b className="block font-medium">{n.title}</b><span className="block truncate font-mono text-xs text-muted">{n.resource_id}</span><span className="text-xs text-muted">{timeAgo(n.created_at)}</span></span></Link></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
