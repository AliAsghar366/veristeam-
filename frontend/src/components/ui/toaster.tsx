"use client";
import { dismiss, useToasts } from "@/stores/toasts";
import { cn } from "@/lib/utils";

export function Toaster() {
  const toasts = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] grid gap-2">
      {toasts.map((t) => (
        <div key={t.id} role="status" className={cn("glass pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl px-4 py-3 text-sm", t.tone === "error" && "border-danger/60", t.tone === "success" && "border-success/60")}>
          <div className="min-w-0"><p className="font-medium">{t.title}</p>{t.detail && <p className="truncate font-mono text-xs text-muted">{t.detail}</p>}</div>
          <button aria-label="Dismiss notification" onClick={() => dismiss(t.id)} className="text-muted hover:text-fg">✕</button>
        </div>
      ))}
    </div>
  );
}
