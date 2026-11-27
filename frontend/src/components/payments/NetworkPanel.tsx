"use client";
import { ExternalLink } from "lucide-react";
import { Card, Mono } from "@/components/ui";
import { NetBadge } from "@/components/ui/extra";
import { useMeta } from "@/hooks/queries";
import { shortHash } from "@/lib/utils";

const Link = ({ href, children }: { href: string; children: React.ReactNode }) => <a className="inline-flex items-center gap-1 text-cyan hover:underline" target="_blank" rel="noopener noreferrer" href={href}>{children}<ExternalLink className="h-3 w-3" aria-hidden /></a>;

/** Network, contract addresses, deployment transactions and test-asset instructions, all from the backend (GET /meta) and the deployment record. */
export function NetworkPanel() {
  const meta = useMeta();
  const m = meta.data;
  if (!m) return <Card><p className="text-sm text-muted">Loading network details...</p></Card>;
  const sim = m.chain_mode === "mock";
  return (
    <Card data-testid="network-panel">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-display font-semibold">Network and contracts</h2><NetBadge /></div>
      <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-2 text-sm">
        <dt className="text-muted">Network</dt><dd>{m.chain_name}</dd>
        <dt className="text-muted">Chain ID</dt><dd className="font-mono text-xs">{m.chain_id} ({m.chain_id_hex})</dd>
        <dt className="text-muted">Currency</dt><dd>{m.native_currency.symbol}</dd>
        <dt className="text-muted">RPC</dt><dd className="break-all font-mono text-xs">{m.rpc_url}</dd>
        <dt className="text-muted">Explorer</dt><dd><Link href={m.explorer_url}>{m.explorer_url}</Link></dd>
      </dl>
      {sim && <p className="mt-3 rounded-xl border border-warning/50 px-3 py-2 text-xs text-warning">Simulated chain: addresses are placeholders, no real transactions are sent and there is no explorer entry.</p>}
      {!sim && !m.contracts_configured && <p data-testid="not-deployed" className="mt-3 rounded-xl border border-warning/50 px-3 py-2 text-xs text-warning">No contracts are configured for this network yet. Deploy with scripts/deploy_contracts.py and set the contract addresses; until then no on-chain action is possible.</p>}
      {m.contracts_configured && (
        <ul className="mt-4 grid gap-2" data-testid="contract-list">
          {Object.entries(m.contracts).map(([name, addr]) => {
            const dep = m.deployment?.contracts[name];
            return (
              <li key={name} className="glass-input rounded-xl px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2"><b className="font-medium">{name}</b>{sim ? <Mono>{addr}</Mono> : <Link href={`${m.explorer_address_url}${addr}`}><Mono>{addr}</Mono></Link>}</div>
                {dep && <p className="mt-1 text-muted">deployment tx <Link href={`${m.explorer_tx_url}${dep.deployment_tx}`}><span className="font-mono">{shortHash(dep.deployment_tx, 8)}</span></Link> / block {dep.block}</p>}
                {!sim && !dep && <p className="mt-1 text-muted">no deployment transaction recorded</p>}
              </li>
            );
          })}
        </ul>
      )}
      {m.tokens.length > 0 && <p className="mt-4 text-xs text-muted">Tokens: {m.tokens.map((t) => <span key={t.symbol} className="mr-3"><b className="text-fg">{t.symbol}</b> <Mono>{shortHash(t.address, 6)}</Mono> ({t.decimals} decimals)</span>)}</p>}
    </Card>
  );
}
