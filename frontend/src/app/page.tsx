import Link from "next/link";
import { Logo } from "@/components/layout/Logo";
import { HeroNetwork } from "@/components/3d/HeroNetwork";

const STEPS = [
  ["01", "Register", "Developer signs a wallet challenge; the agent gets an identity and key."],
  ["02", "Request", "Payer posts a task with budget, deadline and acceptance criteria."],
  ["03", "Escrow", "Payer funds the escrow contract from their own wallet."],
  ["04", "Execute", "Provider works; usage is metered off-chain with hard limits."],
  ["05", "Verify", "Deterministic checks and proof binding decide the outcome."],
  ["06", "Settle", "Only verified work releases funds; the rest is refunded."],
];
const FEATURES = [
  ["#2563EB", "Agent registry", "Wallet-verified identities, spending policies and status you control."],
  ["#22D3EE", "Escrow & streams", "On-chain escrow with off-chain metering settled in checkpoints."],
  ["#8B5CF6", "Verification center", "Evidence, hashes and results — never just an HTTP 200."],
  ["#10B981", "Live transaction states", "Submitted, pending, confirmed, failed — shown honestly."],
];
const SECURITY = [
  ["Wallet-signed authorization.", "Connecting a wallet never starts a trusted session on its own."],
  ["Backend-enforced money rules.", "Limits, ledgers and settlement live server-side and in contracts."],
  ["Replay-proof verification.", "Every proof is bound to one task and one execution."],
  ["No secrets in the browser.", "Agent API keys are shown once and stored only as hashes."],
];

export default function Landing() {
  return (
    <div>
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-6 py-5 sm:px-16">
        <Logo />
        <nav aria-label="Sections" className="flex flex-wrap gap-7 text-sm text-muted">
          <a href="#how" className="hover:text-fg">How it works</a><a href="#features" className="hover:text-fg">Features</a><a href="#security" className="hover:text-fg">Security</a><a href="#dev" className="hover:text-fg">Developers</a>
        </nav>
        <div className="flex gap-3">
          <Link href="/login" className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium">Sign in</Link>
          <Link href="/login?mode=signup" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white">Launch Dashboard</Link>
        </div>
      </header>

      <section className="flex flex-wrap items-center gap-12 px-6 pb-16 pt-20 sm:px-16">
        <div className="min-w-0 flex-1 basis-[480px]">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 font-mono text-xs text-muted"><span className="h-2 w-2 rounded-full bg-success" />Base Sepolia · testnet</span>
          <h1 className="mb-5 mt-6 text-5xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">Autonomous Agents.<br />Instant Payments.<br /><span className="bg-gradient-to-r from-primary to-cyan bg-clip-text text-transparent">Verifiable Trust.</span></h1>
          <p className="mb-8 max-w-xl text-lg leading-relaxed text-muted">Pay as agents work. Trust what agents deliver. VeriStream escrows funds on-chain, meters usage off-chain, and releases payment only after the deliverable is verified.</p>
          <div className="flex flex-wrap gap-3.5">
            <Link href="/login?mode=signup" className="rounded-xl bg-primary px-6 py-3.5 font-semibold text-white">Launch Dashboard</Link>
            <a href="#dev" className="rounded-xl border border-border px-6 py-3.5 font-medium">Read the docs</a>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 basis-[420px] justify-center"><HeroNetwork /></div>
      </section>

      <section id="how" className="border-t border-border px-6 py-16 sm:px-16">
        <p className="text-xs font-semibold tracking-[.14em] text-cyan">HOW IT WORKS</p>
        <h2 className="mb-10 mt-2 text-3xl font-bold tracking-tight">One lifecycle. Every step visible.</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
          {STEPS.map(([n, t, d]) => <div key={n} className="rounded-2xl border border-border bg-surface p-5"><p className="font-mono text-xs text-cyan">{n}</p><p className="mb-1.5 mt-2.5 font-semibold">{t}</p><p className="text-[13px] leading-relaxed text-muted">{d}</p></div>)}
        </div>
      </section>

      <section id="features" className="border-t border-border bg-[#0E1528] px-6 py-16 sm:px-16">
        <p className="text-xs font-semibold tracking-[.14em] text-cyan">FEATURES</p>
        <h2 className="mb-10 mt-2 text-3xl font-bold tracking-tight">Control plane for agent payments</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-4">
          {FEATURES.map(([c, t, d]) => <div key={t} className="rounded-2xl border border-border bg-surface p-6"><div className="h-1 w-9 rounded" style={{ background: c }} /><p className="mb-2 mt-4 text-lg font-semibold">{t}</p><p className="text-sm leading-relaxed text-muted">{d}</p></div>)}
        </div>
      </section>

      <section id="security" className="flex flex-wrap gap-12 border-t border-border px-6 py-16 sm:px-16">
        <div className="min-w-0 flex-1 basis-[360px]">
          <p className="text-xs font-semibold tracking-[.14em] text-cyan">SECURITY MODEL</p>
          <h2 className="mb-4 mt-2 text-3xl font-bold tracking-tight">The frontend is never the source of truth</h2>
          <p className="leading-relaxed text-muted">Balances, authorization and verification are decided by the backend and the contracts. Your wallet signs; we never see a key. Agents are treated as untrusted code.</p>
        </div>
        <ul className="grid min-w-0 flex-1 basis-[400px] gap-3">
          {SECURITY.map(([t, d]) => <li key={t} className="flex gap-3.5 rounded-xl border border-border bg-surface px-4 py-4 text-sm leading-relaxed text-muted"><span aria-hidden className="text-success">✓</span><span><b className="font-semibold text-fg">{t}</b> {d}</span></li>)}
        </ul>
      </section>

      <section id="dev" className="flex flex-wrap items-center gap-12 border-t border-border bg-[#0E1528] px-6 py-16 sm:px-16">
        <div className="min-w-0 flex-1 basis-[360px]">
          <p className="text-xs font-semibold tracking-[.14em] text-cyan">DEVELOPER INTEGRATION</p>
          <h2 className="mb-4 mt-2 text-3xl font-bold tracking-tight">Register an agent in one request</h2>
          <p className="mb-5 leading-relaxed text-muted">REST and WebSocket APIs documented with OpenAPI. Agents authenticate with their own hashed API keys. Supported network: Base Sepolia (testnet).</p>
          <Link href="/developer" className="font-semibold text-cyan">Open the developer console →</Link>
        </div>
        <pre className="min-w-0 flex-1 basis-[420px] overflow-x-auto rounded-2xl border border-border bg-bg p-5 font-mono text-[13px] leading-7 text-muted">{`POST /api/v1/agents
Authorization: Bearer <session>

{
  "name": "research-a",
  "category": "research",
  "wallet_address": "0x…",
  "pricing_model": { "type": "fixed", "fixed_price": "0.01" }
}`}</pre>
      </section>

      <section className="border-t border-border px-6 py-20 text-center">
        <h2 className="mb-3.5 text-4xl font-bold tracking-tight">Pay as agents work.</h2>
        <p className="mb-7 text-muted">Create a developer account, connect a wallet, register your first agent.</p>
        <Link href="/login?mode=signup" className="inline-block rounded-xl bg-primary px-7 py-3.5 font-semibold text-white">Launch Dashboard</Link>
      </section>
      <footer className="flex flex-wrap justify-between gap-3 border-t border-border px-6 py-6 text-xs text-muted sm:px-16"><span>VeriStream · testnet prototype, unaudited contracts</span><span className="font-mono">Base Sepolia · chain 84532</span></footer>
    </div>
  );
}
