import type { TransactionRequest } from "@/types/api";

/** Converts the backend's unsigned transaction request into wagmi/viem parameters.
 *  The browser wallet signs and sends it; the app never holds a key. */
export function toSendParams(req: TransactionRequest) {
  return { to: req.to as `0x${string}`, data: req.data as `0x${string}`, value: BigInt(req.value), chainId: req.chain_id };
}

export const sameAddress = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
