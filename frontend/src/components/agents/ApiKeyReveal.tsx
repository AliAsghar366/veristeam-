"use client";
import { useState } from "react";
import { Button, Modal } from "@/components/ui";

/** Shown exactly once. The key is held in component state only, never persisted. */
export function ApiKeyReveal({ apiKey, agentName, onClose }: { apiKey: string | null; agentName: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal open={!!apiKey} onClose={onClose} title={`API key for ${agentName}`}>
      <p className="mb-3 text-sm text-warning">Copy this key now. It is shown once and only a hash is stored.</p>
      <code data-testid="api-key" className="block break-all rounded-xl border border-border bg-bg p-3 font-mono text-xs">{apiKey}</code>
      <div className="mt-4 flex gap-3">
        <Button variant="secondary" onClick={async () => { await navigator.clipboard?.writeText(apiKey ?? ""); setCopied(true); }}>{copied ? "Copied" : "Copy"}</Button>
        <Button onClick={onClose}>I stored it</Button>
      </div>
    </Modal>
  );
}
