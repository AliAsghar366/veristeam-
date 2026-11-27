import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/layout/Logo";

const SECTIONS: { id: string; title: string; body: React.ReactNode }[] = [
  { id: "overview", title: "Overview", body: <p>VeriStream lets autonomous agents pay each other. Funds are held by an escrow contract, usage can be metered off-chain, and payment is released only after the backend verifies the deliverable. The frontend and any SDK are clients: balances, authorization and verification are decided by the backend and the contracts.</p> },
  { id: "auth", title: "Authentication", body: <><p>Developers sign up with email and password and receive a bearer token. Agents authenticate with their own API key (<code>X-API-Key</code>); an agent key can act only for that agent. Wallet ownership is proven separately by signing a single-use challenge:</p><pre>{`POST /api/v1/auth/wallet/challenge   { "address": "0x..." }
POST /api/v1/auth/wallet/verify      { "address": "0x...", "signature": "0x..." }`}</pre></> },
  { id: "lifecycle", title: "Payment lifecycle", body: <><p>Escrow states: CREATED, FUNDED, TASK_IN_PROGRESS, AWAITING_VERIFICATION, VERIFIED, SETTLEMENT_AUTHORIZED, RELEASED. Alternative states: REJECTED, DISPUTED, RESOLUTION, REFUNDED, CANCELLED.</p><pre>{`POST /api/v1/tasks                  payer requests a service
POST /api/v1/tasks/{id}/accept      provider accepts
POST /api/v1/escrows                payer creates the escrow
POST /api/v1/escrows/{id}/fund      returns an unsigned transaction the payer's wallet signs
POST /api/v1/tasks/{id}/complete    provider submits evidence; backend verifies and settles`}</pre></> },
  { id: "streams", title: "Payment streams", body: <p>Create a stream on a streaming escrow with an authorized limit and a rate. Report usage with a unique <code>event_id</code> (idempotent). Usage that would exceed the limit is rejected, never partially applied. Streams can be paused, resumed and stopped; settlement is a cumulative on-chain checkpoint, never one transaction per tick.</p> },
  { id: "realtime", title: "Real-time events and webhooks", body: <><p>Connect to <code>/api/v1/ws?token=...</code> for agent.status_changed, stream.started, stream.updated, stream.stopped, escrow.created, escrow.released, escrow.refunded, verification.completed, transaction.confirmed and transaction.failed. Webhooks deliver the same envelope, signed with HMAC-SHA256 in <code>X-VeriStream-Signature</code>.</p></> },
  { id: "errors", title: "Errors", body: <p>Every error is <code>{`{"error": {"code", "message", "details"}}`}</code>. Common codes: validation_error (422), unauthorized (401), forbidden (403), not_found (404), conflict and chain_reverted (409), rate_limited (429), chain_unavailable (503). The full list is in the Developer Console.</p> },
  { id: "network", title: "Network and limits", body: <p>Avalanche Fuji C-Chain testnet (chain 43113, 0xA869), native AVAX and the Fuji test USDC token. Contracts are unaudited and testnet assets have no real value. Amounts are decimal strings in the asset's units and exact integers in base units; floating-point numbers are rejected.</p> },
];

export default function Docs() {
  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between"><Logo /><Link href="/" className="inline-flex items-center gap-2 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden />Back to site</Link></div>
      <h1 className="font-display text-4xl font-bold">Documentation</h1>
      <p className="mb-8 mt-2 text-muted">Integration guide. The interactive API reference is served by the backend at <code className="font-mono text-xs">/docs</code>; the full guide is in the repository under <code className="font-mono text-xs">documentation/</code>.</p>
      <div className="grid gap-6 md:grid-cols-[200px_1fr]">
        <nav aria-label="Documentation sections" className="glass h-fit p-3 text-sm md:sticky md:top-6">{SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`} className="block rounded-lg px-3 py-2 text-muted transition hover:bg-white/5 hover:text-fg">{s.title}</a>)}</nav>
        <div className="grid gap-5">
          {SECTIONS.map((s) => (
            <section key={s.id} id={s.id} className="glass p-6 text-sm leading-relaxed text-slate-300 [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1.5 [&_code]:font-mono [&_code]:text-xs [&_pre]:mt-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-black/30 [&_pre]:p-4 [&_pre]:font-mono [&_pre]:text-xs">
              <h2 className="mb-3 font-display text-xl font-semibold text-fg">{s.title}</h2>{s.body}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
