"use client";
import { ExternalLink } from "lucide-react";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { erc20Abi, formatUnits } from "viem";
import { Card } from "@/components/ui";
import { useMeta } from "@/hooks/queries";
import { netKind } from "@/lib/network";

/** How to get test assets, plus the connected wallet's real on-chain balances. Faucet assets are testnet tokens with no value. */
export function FaucetCard() {
  const meta = useMeta();
  const { address, isConnected } = useAccount();
  const m = meta.data;
  const simulated = netKind(m) === "simulated";
  const usdc = m?.tokens.find((t) => t.symbol === "USDC");
  const native = useBalance({ address, query: { enabled: !!address && !simulated } });
  const tok = useReadContract({ address: usdc?.address as `0x${string}`, abi: erc20Abi, functionName: "balanceOf", args: [address as `0x${string}`], query: { enabled: !!address && !!usdc && !simulated } });
  const sym = m?.native_currency.symbol ?? "AVAX";
  return (
    <Card data-testid="faucet-card">
      <h2 className="mb-2 font-display font-semibold">Test assets</h2>
      <p className="mb-3 text-xs text-muted">{m?.faucets.note ?? "Faucet assets are testnet tokens with no real value."} Balances are never assumed: fund your wallet before creating an escrow.</p>
      <dl className="mb-3 grid grid-cols-[110px_1fr] gap-2 text-sm">
        <dt className="text-muted">{sym} balance</dt><dd className="num" data-testid="native-balance">{!isConnected ? "connect a wallet" : simulated ? "n/a (simulated chain)" : native.isLoading ? "..." : native.data ? `${Number(formatUnits(native.data.value, native.data.decimals)).toFixed(4)} ${sym}` : "unavailable"}</dd>
        {usdc && <><dt className="text-muted">USDC balance</dt><dd className="num" data-testid="usdc-balance">{!isConnected ? "connect a wallet" : simulated ? "n/a (simulated chain)" : tok.isLoading ? "..." : tok.data !== undefined ? `${Number(formatUnits(tok.data as bigint, usdc.decimals)).toFixed(2)} USDC` : "unavailable"}</dd></>}
      </dl>
      <ol className="grid list-decimal gap-1.5 pl-5 text-xs text-muted">
        <li>Connect Core Wallet (or another EVM wallet) and switch to {m?.chain_name.replace(" (simulated)", "") ?? "Avalanche Fuji"}.</li>
        <li>Request test {sym} from the <a className="inline-flex items-center gap-1 text-cyan" target="_blank" rel="noopener noreferrer" href={m?.faucets.native ?? "#"}>Avalanche faucet<ExternalLink className="h-3 w-3" aria-hidden /></a>. You need it for the escrow amount and for gas.</li>
        {usdc && <li>For USDC escrows, request test USDC from the <a className="inline-flex items-center gap-1 text-cyan" target="_blank" rel="noopener noreferrer" href={m?.faucets.usdc ?? "#"}>Circle faucet<ExternalLink className="h-3 w-3" aria-hidden /></a> (select Avalanche Fuji). The first USDC escrow asks for an approval transaction before the deposit.</li>}
      </ol>
    </Card>
  );
}
