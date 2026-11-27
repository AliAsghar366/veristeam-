"use client";
import { useCallback } from "react";
import { useAccount, useChainId, useConnect, useDisconnect, useSendTransaction, useSignMessage, useSwitchChain } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { authService, escrowService } from "@/services";
import { sameAddress, toSendParams } from "@/contracts/escrow";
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

/** Fund an escrow. In real-chain mode the payer's wallet signs the deposit; in simulated mode the backend does it. */
export function useFundEscrow() {
  const { address } = useAccount();
  const chainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const { sendTransactionAsync } = useSendTransaction();
  return useCallback(async (escrow: Escrow): Promise<EscrowAction> => {
    let res = await escrowService.fund(escrow.id);
    if (res.transaction || !res.transaction_request) return res; // already funded or simulated wallet
    if (!address) throw new Error("Connect the payer wallet to fund this escrow");
    if (!sameAddress(address, escrow.payer_wallet)) throw new Error(`Connect the payer wallet (${escrow.payer_wallet}) to fund this escrow`);
    const req = res.transaction_request;
    if (chainId !== req.chain_id) await switchChainAsync({ chainId: req.chain_id });
    const hash = await sendTransactionAsync(toSendParams(req));
    res = await escrowService.fund(escrow.id, hash);
    return res;
  }, [address, chainId, sendTransactionAsync, switchChainAsync]);
}
