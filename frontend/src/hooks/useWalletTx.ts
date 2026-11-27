"use client";
import { useCallback } from "react";
import { useAccount, useConfig, useSendTransaction, useSwitchChain } from "wagmi";
import { getTransactionReceipt, waitForTransactionReceipt } from "wagmi/actions";
import { toSendParams } from "@/contracts/escrow";
import { txTracker } from "@/stores/txTracker";
import type { TransactionRequest } from "@/types/api";

export class WalletTxError extends Error {
  constructor(public kind: "rejected" | "reverted" | "failed", message: string, public hash?: string) { super(message); }
}

/** EIP-1193 code 4001 / viem UserRejectedRequestError: the user declined in the wallet. */
export function isUserRejection(e: unknown): boolean {
  const x = e as { code?: number; name?: string; message?: string; cause?: { code?: number; name?: string } };
  return x?.code === 4001 || x?.cause?.code === 4001 || x?.name === "UserRejectedRequestError" || x?.cause?.name === "UserRejectedRequestError" || /user (rejected|denied)/i.test(x?.message ?? "");
}

/** Send a backend-built transaction request with the user's wallet, switch to the right chain if needed, and wait for the receipt.
 *  Every state (awaiting wallet, pending, confirmed, reverted, rejected) is tracked and surfaced; nothing is reported as done before the receipt. */
export function useWalletTx() {
  const config = useConfig();
  const { chainId: walletChain } = useAccount();
  const { sendTransactionAsync } = useSendTransaction();
  const { switchChainAsync } = useSwitchChain();

  return useCallback(async (req: TransactionRequest, label: string) => {
    const id = txTracker.add(label);
    let sent: `0x${string}` | undefined;
    try {
      if (walletChain !== req.chain_id) await switchChainAsync({ chainId: req.chain_id });
      const hash = await sendTransactionAsync(toSendParams(req));
      sent = hash;
      txTracker.update(id, { hash, state: "pending" });
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: req.chain_id, timeout: 180_000 });
      if (receipt.status !== "success") {
        txTracker.update(id, { state: "reverted", error: "The transaction was mined but reverted on-chain." });
        throw new WalletTxError("reverted", "The transaction reverted on-chain. No funds moved.", hash);
      }
      txTracker.update(id, { state: "confirmed" });
      return { hash, receipt };
    } catch (e) {
      if (e instanceof WalletTxError) throw e;
      if (sent) {
        // wagmi tries to decode a revert reason with eth_call and some nodes answer that call with an internal error:
        // the receipt is the source of truth for whether the mined transaction succeeded.
        const receipt = await getTransactionReceipt(config, { hash: sent, chainId: req.chain_id }).catch(() => null);
        if (receipt?.status === "reverted") {
          txTracker.update(id, { state: "reverted", error: "The transaction was mined but reverted on-chain." });
          throw new WalletTxError("reverted", "The transaction reverted on-chain. No funds moved.", sent);
        }
        if (receipt?.status === "success") { txTracker.update(id, { state: "confirmed" }); return { hash: sent, receipt }; }
      }
      if (isUserRejection(e)) {
        txTracker.update(id, { state: "rejected", error: "You rejected the request in your wallet." });
        throw new WalletTxError("rejected", "You rejected the transaction in your wallet. Nothing was sent.");
      }
      const msg = e instanceof Error ? e.message.split("\n")[0] : String(e);
      txTracker.update(id, { state: "failed", error: msg });
      throw new WalletTxError("failed", msg);
    }
  }, [config, walletChain, sendTransactionAsync, switchChainAsync]);
}
