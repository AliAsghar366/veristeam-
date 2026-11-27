"use client";
import { useSyncExternalStore } from "react";

export type TxState = "awaiting_wallet" | "pending" | "confirmed" | "reverted" | "rejected" | "failed";
export interface TrackedTx { id: number; label: string; state: TxState; hash?: string; error?: string; at: number }

let items: TrackedTx[] = [];
let n = 0;
const subs = new Set<() => void>();
const emit = () => { items = [...items]; subs.forEach((f) => f()); };

export const txTracker = {
  add(label: string): number { const id = ++n; items = [{ id, label, state: "awaiting_wallet", at: Date.now() } as TrackedTx, ...items].slice(0, 8); subs.forEach((f) => f()); return id; },
  update(id: number, patch: Partial<TrackedTx>) { items = items.map((t) => (t.id === id ? { ...t, ...patch } : t)); subs.forEach((f) => f()); },
  dismiss(id: number) { items = items.filter((t) => t.id !== id); emit(); },
  useItems: () => useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => items, () => items),
};
