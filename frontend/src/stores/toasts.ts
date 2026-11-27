"use client";
import { useSyncExternalStore } from "react";

export interface Toast { id: number; tone: "info" | "success" | "error"; title: string; detail?: string }
let toasts: Toast[] = [];
let n = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function toast(t: Omit<Toast, "id">) {
  const item = { ...t, id: ++n };
  toasts = [...toasts.slice(-4), item];
  emit();
  setTimeout(() => dismiss(item.id), 6000);
}
export function dismiss(id: number) { toasts = toasts.filter((x) => x.id !== id); emit(); }
export function useToasts() {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => toasts, () => toasts);
}
