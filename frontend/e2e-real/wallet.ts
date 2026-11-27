import type { Browser, BrowserContext, Page } from "@playwright/test";
import { keccak256, toBytes, createPublicClient, http, hexToBigInt, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

export const RPC = "http://127.0.0.1:8545";
export const CHAIN_ID = 43113; // same id as Fuji; the node is a local Hardhat chain
export const devKey = (i: number): Hex => keccak256(toBytes(`veristream-dev-key-${i}`));
export const devAddress = (i: number) => privateKeyToAccount(devKey(i)).address;
export const pub = createPublicClient({ transport: http(RPC) });

async function rpc(method: string, params: unknown[] = []) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code });
  return j.result;
}

export interface WalletControl { calls: string[]; rejectNext: boolean; mineRevertNext: boolean; startChain: number }

/** A real EIP-1193 wallet for the browser: personal_sign and eth_sendTransaction are signed in Node with a private key and
 *  broadcast to the node. It can be told to reject the next request (user declines) or to broadcast a transaction that will revert on-chain. */
/** Fresh random key funded from the node's unlocked dev account (each test needs its own wallet: a wallet can be verified by one account only).
 *  `usdc` > 0 also mints that many test-token base units to it. */
export async function fundedKey(opts: { usdc?: bigint; token?: string } = {}): Promise<Hex> {
  const key = generatePrivateKey();
  const addr = privateKeyToAccount(key).address;
  const [from] = (await rpc("eth_accounts")) as string[]; // Hardhat's unlocked account 0
  await rpc("eth_sendTransaction", [{ from, to: addr, value: "0x" + (100n * 10n ** 18n).toString(16) }]);
  if (opts.usdc && opts.token) {
    const data = "0x40c10f19" + addr.toLowerCase().replace("0x", "").padStart(64, "0") + opts.usdc.toString(16).padStart(64, "0"); // mint(address,uint256)
    await rpc("eth_sendTransaction", [{ from, to: opts.token, data }]);
  }
  return key;
}

export async function newRealWallet(browser: Browser, key: Hex, startChain = CHAIN_ID) {
  const ctx: BrowserContext = await browser.newContext();
  const account = privateKeyToAccount(key);
  const ctl: WalletControl = { calls: [], rejectNext: false, mineRevertNext: false, startChain };
  let chainId = startChain;
  await ctx.exposeBinding("__rpc", async (_s, method: string, params: unknown[]) => {
    ctl.calls.push(method);
    try {
      switch (method) {
        case "eth_requestAccounts": case "eth_accounts": return { result: [account.address] };
        case "eth_chainId": return { result: "0x" + chainId.toString(16) };
        case "wallet_switchEthereumChain": {
          const want = parseInt((params as { chainId: string }[])[0].chainId, 16);
          if (want !== CHAIN_ID) return { error: { code: 4902, message: "Unrecognized chain" } };
          chainId = want; return { result: null, switched: "0x" + want.toString(16) };
        }
        case "personal_sign": return { result: await account.signMessage({ message: { raw: (params as Hex[])[0] } }) };
        case "eth_sendTransaction": {
          if (ctl.rejectNext) { ctl.rejectNext = false; return { error: { code: 4001, message: "User rejected the request." } }; }
          const tx = (params as Record<string, string>[])[0];
          if (chainId !== CHAIN_ID) return { error: { code: -32603, message: "Wallet is on the wrong network" } };
          let value = tx.value ? hexToBigInt(tx.value as Hex) : 0n;
          let gas: bigint;
          if (ctl.mineRevertNext) { ctl.mineRevertNext = false; value = value > 0n ? value - 1n : value; gas = 300000n; } // bypass estimation: the tx is mined and reverts
          else gas = (hexToBigInt(await rpc("eth_estimateGas", [{ from: account.address, to: tx.to, data: tx.data, value: tx.value ?? "0x0" }])) * 12n) / 10n;
          const nonce = Number(hexToBigInt(await rpc("eth_getTransactionCount", [account.address, "pending"])));
          const gasPrice = hexToBigInt(await rpc("eth_gasPrice"));
          const raw = await account.signTransaction({ type: "legacy", chainId: CHAIN_ID, nonce, gas, gasPrice, to: tx.to as Hex, data: tx.data as Hex, value });
          return { result: await rpc("eth_sendRawTransaction", [raw]) };
        }
        default: return { result: await rpc(method, params) };
      }
    } catch (e) { const x = e as { code?: number; message?: string }; return { error: { code: x.code ?? -32603, message: x.message ?? String(e) } }; }
  });
  await ctx.addInitScript(() => {
    const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
    const call = (window as unknown as { __rpc: (m: string, p: unknown[]) => Promise<{ result?: unknown; error?: { code: number; message: string }; switched?: string }> }).__rpc;
    (window as unknown as { ethereum: unknown }).ethereum = {
      isCoreWallet: true,
      request: async ({ method, params }: { method: string; params?: unknown[] }) => {
        const r = await call(method, params ?? []);
        if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
        if (r.switched) (listeners["chainChanged"] ?? []).forEach((f) => f(r.switched));
        return r.result;
      },
      on: (e: string, f: (...a: unknown[]) => void) => { (listeners[e] ||= []).push(f); },
      removeListener: (e: string, f: (...a: unknown[]) => void) => { listeners[e] = (listeners[e] ?? []).filter((x) => x !== f); },
    };
  });
  const page: Page = await ctx.newPage();
  return { ctx, page, account, ctl };
}

export const balance = async (addr: string) => BigInt(await rpc("eth_getBalance", [addr, "latest"]));
export async function tokenBalance(token: string, addr: string) {
  const data = "0x70a08231" + addr.toLowerCase().replace("0x", "").padStart(64, "0");
  return BigInt(await rpc("eth_call", [{ to: token, data }, "latest"]));
}
