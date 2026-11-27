"use client";
import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }>(
  ({ className, variant = "primary", loading, disabled, children, ...p }, ref) => (
    <button
      ref={ref} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cn(
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition duration-200 disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "btn-primary text-white",
        variant === "secondary" && "border border-white/15 bg-white/[.06] text-fg backdrop-blur-md hover:border-cyan/50 hover:bg-white/10",
        variant === "ghost" && "text-muted hover:text-fg",
        variant === "danger" && "border border-danger/50 bg-danger/10 text-red-300 hover:bg-danger/20",
        className,
      )}
      {...p}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  ),
);
Button.displayName = "Button";

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("glass p-5", className)} {...p}>{children}</div>;
}

export function Spinner({ className }: { className?: string }) {
  return <svg role="status" aria-label="Loading" className={cn("animate-spin text-cyan", className ?? "h-5 w-5")} viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>;
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-lg bg-border/60", className)} />;

const TONES: Record<string, string> = {
  green: "text-success border-success/60", amber: "text-warning border-warning/60", red: "text-danger border-danger/60",
  cyan: "text-cyan border-cyan/60", violet: "text-violet border-violet/60", gray: "text-muted border-border",
};
const STATUS_TONE: Record<string, string> = {
  active: "green", verified: "green", settled: "green", confirmed: "green", RELEASED: "green", FUNDED: "cyan", RESOLUTION: "violet",
  pending: "amber", submitted: "amber", requested: "gray", accepted: "cyan", in_progress: "cyan", TASK_IN_PROGRESS: "cyan", AWAITING_VERIFICATION: "amber",
  CREATED: "gray", VERIFIED: "green", SETTLEMENT_AUTHORIZED: "green", limit_reached: "amber",
  rejected: "red", failed: "red", REJECTED: "red", DISPUTED: "red", disputed: "red", suspended: "red", expired: "gray", inactive: "gray", stopped: "gray", REFUNDED: "amber", refunded: "amber", resolved: "violet", open: "red",
};
export function StatusBadge({ status }: { status: string }) {
  return <span data-testid="status-badge" className={cn("inline-block whitespace-nowrap rounded-full border bg-white/[.04] px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur", TONES[STATUS_TONE[status] ?? "gray"])}>{status}</span>;
}

export const Mono = ({ children, className, title }: { children: ReactNode; className?: string; title?: string }) => <span title={title} className={cn("font-mono text-xs break-all", className)}>{children}</span>;

export function Field({ label, error, hint, children, id }: { label: string; error?: string; hint?: string; children: ReactNode; id: string }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
const inputCls = "glass-input min-h-10 w-full rounded-xl px-3 text-sm text-fg placeholder:text-muted/60";
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => <input ref={ref} className={cn(inputCls, className)} {...p} />);
Input.displayName = "Input";
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => <select ref={ref} className={cn(inputCls, className)} {...p} />);
Select.displayName = "Select";
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => <textarea ref={ref} className={cn(inputCls, "py-2 font-mono text-xs", className)} {...p} />);
Textarea.displayName = "Textarea";

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); prev?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#050816]/60 p-4 backdrop-blur-sm sm:p-10" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={cn("glass glass-strong w-full p-6", wide ? "max-w-3xl" : "max-w-lg")}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button aria-label="Close dialog" onClick={onClose} className="rounded-lg p-1.5 text-muted transition hover:bg-white/10 hover:text-fg"><X className="h-4 w-4" aria-hidden /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return <div className="glass flex flex-col items-center gap-2 border-dashed px-6 py-12 text-center"><p className="font-medium">{title}</p>{hint && <p className="max-w-md text-sm text-muted">{hint}</p>}{action}</div>;
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Something went wrong";
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 glass border-danger/40 p-4 text-sm"><span className="text-danger">{msg}</span>{retry && <Button variant="secondary" onClick={retry}>Retry</Button>}</div>;
}

/** Standard loading / error / empty handling for any query. */
export function QueryBoundary<T>({ q, children, isEmpty, empty, skeleton }: {
  q: { isLoading: boolean; isError: boolean; error: unknown; data: T | undefined; refetch: () => unknown };
  children: (data: T) => ReactNode; isEmpty?: (d: T) => boolean; empty?: ReactNode; skeleton?: ReactNode;
}) {
  if (q.isLoading) return <>{skeleton ?? <div className="grid gap-3"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}</>;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (q.data === undefined) return null;
  if (isEmpty?.(q.data)) return <>{empty}</>;
  return <>{children(q.data)}</>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>{subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function DataTable({ head, children, label }: { head: string[]; children: ReactNode; label: string }) {
  return (
    <div className="glass overflow-x-auto">
      <table aria-label={label} className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="text-[11px] uppercase tracking-wider text-muted">{head.map((h) => <th key={h} scope="col" className="px-4 py-3.5 font-medium">{h}</th>)}</tr></thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-white/10 [&>tr:hover]:bg-white/[.04]">{children}</tbody>
      </table>
    </div>
  );
}

export const Amount = ({ value, currency = "AVAX", className }: { value: string; currency?: string; className?: string }) => <span className={cn("num", className)}>{value} <span className="text-muted">{currency}</span></span>;
