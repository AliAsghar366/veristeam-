import { defineChain } from "viem";

/** Network configuration comes from the environment (NEXT_PUBLIC_*). Defaults target Avalanche Fuji C-Chain.
 *  The backend's GET /meta is the runtime source of truth for contracts, tokens and explorer links; this is the wallet-side chain definition. */
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

export const CHAIN_ID = num(process.env.NEXT_PUBLIC_CHAIN_ID, 43113);
export const CHAIN_NAME = process.env.NEXT_PUBLIC_CHAIN_NAME ?? "Avalanche Fuji C-Chain";
export const CHAIN_RPC = process.env.NEXT_PUBLIC_CHAIN_RPC_URL ?? "https://api.avax-test.network/ext/bc/C/rpc";
export const NATIVE_SYMBOL = process.env.NEXT_PUBLIC_NATIVE_CURRENCY ?? "AVAX";
export const EXPLORER_URL = (process.env.NEXT_PUBLIC_EXPLORER_URL ?? "https://explorer-test.avax.network/c-chain").replace(/\/$/, "");

export const appChain = defineChain({
  id: CHAIN_ID,
  name: CHAIN_NAME,
  nativeCurrency: { name: NATIVE_SYMBOL, symbol: NATIVE_SYMBOL, decimals: 18 },
  rpcUrls: { default: { http: [CHAIN_RPC] } },
  blockExplorers: { default: { name: "Avalanche Explorer", url: EXPLORER_URL } },
  testnet: (process.env.NEXT_PUBLIC_IS_TESTNET ?? "true") !== "false",
});

export const txUrl = (hash: string, base = EXPLORER_URL) => `${base.replace(/\/$/, "")}/tx/${hash}`;
export const addressUrl = (addr: string, base = EXPLORER_URL) => `${base.replace(/\/$/, "")}/address/${addr}`;
