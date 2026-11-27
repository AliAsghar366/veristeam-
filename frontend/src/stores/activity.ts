"use client";
import { useSyncExternalStore } from "react";
import type { RealtimeEvent } from "@/types/api";

let events: RealtimeEvent[] = [];
let connected = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (cb: () => void) => { subs.add(cb); return () => subs.delete(cb); };

export const useActivity = {
  push(e: RealtimeEvent) { events = [e, ...events].slice(0, 50); emit(); },
  setConnected(c: boolean) { connected = c; events = [...events]; emit(); },
  useEvents: () => useSyncExternalStore(subscribe, () => events, () => events),
  useConnected: () => useSyncExternalStore(subscribe, () => connected, () => false),
};
