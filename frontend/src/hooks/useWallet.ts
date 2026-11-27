"use client";
import { useCallback } from "react";
import { useAccount, useConnect, useDisconnect, useSignMessage } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { authService, escrowService } from "@/services";
import { sameAddress } from "@/contracts/escrow";
import { useWalletTx } from "@/hooks/useWalletTx";
import { api } from "@/lib/api";
import type { EscrowAction, Escrow } from "@/types/api";

export function useWallet() {
  const { address, isConnected, chainId } = useAccount();
  const { connectAsync, connectors, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const hasProvider = typeof window !== "undefined" && !!(window as unknown as { ethereum?: unknown }).ethereum;
  const connect = useCallback(async () => { await connectAsync({ connector: connectors[0] }); }, [connectAsync, connectors]);
  return { address, isConnected, chainId, connect, disconnect, connecting, hasProvider };
}

/** Prove ownership of the connected wallet to the backend (challenge -> signature -> verify). */
export function useVerifyWallet() {
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const qc = useQueryClient();
  return useCallback(async () => {
    if (!address) throw new Error("Connect a wallet first");
    const ch = await authService.challenge(address);
    const signature = await signMessageAsync({ message: ch.message });
    const w = await authService.verifyWallet(address, signature, ch.challenge_id);
    await qc.invalidateQueries({ queryKey: ["wallets"] });
    return w;
  }, [address, signMessageAsync, qc]);
}

/** Fund an escrow with real assets signed by the payer's wallet:
 *  native coin -> one deposit transaction; ERC-20 -> approve (if allowance is insufficient) then deposit.
 *  Each transaction is awaited to a successful receipt, then the backend is told the hash and asked to apply confirmed events.
 *  In simulated-chain mode the backend funds on the payer's behalf and returns a transaction directly (clearly labelled Simulated). */
export function useFundEscrow() {
  const { address } = useAccount();
  const sendTx = useWalletTx();
  const qc = useQueryClient();
  return useCallback(async (escrow: Escrow): Promise<EscrowAction> => {
    let res = await escrowService.fund(escrow.id);
    if (res.transaction || !res.transaction_request) return res; // already funded, or simulated chain
    if (!address) throw new Error("Connect the payer wallet to fund this escrow");
    if (!sameAddress(address, escrow.payer_wallet)) throw new Error(`Connect the payer wallet (${escrow.payer_wallet}) to fund this escrow`);
    if (res.approval_request) {
      await sendTx(res.approval_request, `Approve ${escrow.currency} for escrow`);
      res = await escrowService.fund(escrow.id); // re-read: allowance is now sufficient
      if (res.approval_request) throw new Error("Allowance is still insufficient after approval; try again once the approval is confirmed.");
    }
    const { hash } = await sendTx(res.transaction_request!, `Fund escrow with ${escrow.deposit_amount} ${escrow.currency}`);
    res = await escrowService.fund(escrow.id, hash);
    await api("/transactions/sync", { method: "POST" }).catch(() => undefined); // apply the confirmed event now instead of waiting for the poller
    res = await escrowService.fund(escrow.id);
    await qc.invalidateQueries();
    return res;
  }, [address, sendTx, qc]);
}
