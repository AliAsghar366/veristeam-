"use client";
import { useSyncExternalStore } from "react";

export interface Prefs { reduce3d: boolean; compact: boolean }
const KEY = "vs.prefs";
const DEFAULT: Prefs = { reduce3d: false, compact: false };
let cache: Prefs | null = null;
const subs = new Set<() => void>();

function read(): Prefs {
  if (cache) return cache;
  try { cache = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { cache = DEFAULT; }
  return cache!;
}
export function setPrefs(p: Partial<Prefs>) {
  cache = { ...read(), ...p };
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* storage blocked: preference lasts for this session only */ }
  subs.forEach((f) => f());
}
export const usePrefs = () => useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, read, () => DEFAULT);
