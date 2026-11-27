import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

export const API = "http://localhost:8000/api/v1";
export const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** An EIP-1193 wallet injected into the page. Signing happens in Node with a real key, like a browser wallet would;
 *  the app under test never sees the key. */
export async function newWalletUser(browser: Browser, opts: { wallet?: boolean; noWebgl?: boolean } = {}) {
  const ctx: BrowserContext = await browser.newContext();
  const account = privateKeyToAccount(generatePrivateKey());
  if (opts.wallet !== false) {
    await ctx.exposeBinding("__sign", async (_s, hex: string) => {
      const msg = Buffer.from(hex.slice(2), "hex").toString("utf8");
      return account.signMessage({ message: msg });
    });
    await ctx.addInitScript((addr) => {
      const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
      (window as unknown as { ethereum: unknown }).ethereum = {
        isMetaMask: true,
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          switch (method) {
            case "eth_requestAccounts": case "eth_accounts": return [addr];
            case "eth_chainId": return "0x14a34";
            case "wallet_switchEthereumChain": return null;
            case "personal_sign": return (window as unknown as { __sign: (h: string) => Promise<string> }).__sign((params as string[])[0]);
            default: throw new Error(`unsupported method ${method}`);
          }
        },
        on: (e: string, f: () => void) => { (listeners[e] ||= []).push(f); },
        removeListener: () => {},
      };
    }, account.address);
  }
  if (opts.noWebgl) {
    await ctx.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        if (/webgl/.test(type)) return null;
        return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
      } as never;
    });
  }
  const page = await ctx.newPage();
  return { ctx, page, account };
}

export async function signUp(page: Page, email: string, password = "correct-horse-battery") {
  await page.goto("/login?mode=signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function connectWallet(page: Page) {
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.getByTestId("wallet-address")).toBeVisible();
}

export async function registerAgent(page: Page, v: { name: string; category: string; price: string; description?: string }) {
  await page.goto("/agents");
  await page.getByRole("button", { name: "Register agent" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Register agent" });
  await dialog.getByRole("button", { name: "Sign & verify wallet" }).click();
  await dialog.getByLabel("Name").fill(v.name);
  await dialog.getByLabel("Service category").fill(v.category);
  await dialog.getByLabel("Description").fill(v.description ?? "e2e agent");
  await dialog.getByLabel("Price (ETH)").fill(v.price);
  await dialog.getByRole("button", { name: "Register agent" }).click();
  const key = page.getByTestId("api-key");
  await expect(key).toContainText("vsk_");
  const apiKey = (await key.textContent())!;
  await page.getByRole("button", { name: "I stored it" }).click();
  await expect(page.getByRole("link", { name: v.name })).toBeVisible();
  return apiKey;
}
