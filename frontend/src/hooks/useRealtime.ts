"use client";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { WS_URL } from "@/lib/env";
import { session } from "@/lib/api";
import { toast } from "@/stores/toasts";
import { useActivity } from "@/stores/activity";
import type { RealtimeEvent } from "@/types/api";

const INVALIDATE: Record<string, string[]> = {
  "agent.status_changed": ["agents", "overview", "notifications"],
  "stream.started": ["streams", "overview"], "stream.updated": ["streams", "overview"], "stream.stopped": ["streams", "overview"],
  "escrow.created": ["escrows", "overview", "tasks", "notifications"], "escrow.released": ["escrows", "overview", "tasks", "streams", "notifications", "audit"], "escrow.refunded": ["escrows", "overview", "tasks", "notifications"],
  "verification.completed": ["verifications", "tasks", "escrows", "overview", "notifications", "audit"],
  "transaction.confirmed": ["transactions", "escrows", "streams", "tasks", "overview"], "transaction.failed": ["transactions"],
};
const LABEL: Record<string, string> = {
  "escrow.released": "Escrow released", "escrow.refunded": "Escrow refunded", "escrow.created": "Escrow created",
  "verification.completed": "Verification completed", "transaction.failed": "Transaction failed",
  "stream.started": "Stream started", "stream.stopped": "Stream stopped", "agent.status_changed": "Agent status changed",
};

/** Authenticated WebSocket with exponential-backoff reconnect; events invalidate the relevant queries. */
export function useRealtime(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | null = null, closed = false, retry = 0, timer: ReturnType<typeof setTimeout>;
    const connect = () => {
      const t = session.get();
      if (!t || closed) return;
      ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(t)}`);
      ws.onopen = () => { retry = 0; useActivity.setConnected(true); };
      ws.onmessage = (m) => {
        let ev: RealtimeEvent;
        try { ev = JSON.parse(m.data); } catch { return; }
        if (!ev.type) return;
        useActivity.push(ev);
        (INVALIDATE[ev.type] ?? []).forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
        if (LABEL[ev.type]) toast({ tone: ev.type === "transaction.failed" ? "error" : "info", title: LABEL[ev.type], detail: ev.resource_id });
      };
      ws.onclose = () => { useActivity.setConnected(false); if (!closed) timer = setTimeout(connect, Math.min(15000, 500 * 2 ** retry++)); };
      ws.onerror = () => ws?.close();
    };
    connect();
    return () => { closed = true; clearTimeout(timer); ws?.close(); useActivity.setConnected(false); };
  }, [enabled, qc]);
}
