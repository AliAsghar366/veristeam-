import { expect, test, type Page } from "@playwright/test";
import { balance, CHAIN_ID, fundedKey, newRealWallet, tokenBalance, pub } from "./wallet";

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const API = "http://localhost:8001/api/v1";

async function signUp(p: Page, email: string) {
  await p.goto("/login?mode=signup");
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Password").fill("correct-horse-battery");
  await p.getByRole("button", { name: "Create account" }).click();
  await expect(p).toHaveURL(/\/dashboard/);
}
async function connect(p: Page) {
  await p.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(p.getByTestId("wallet-address")).toBeVisible();
}
async function registerAgent(p: Page, name: string, category: string, price: string) {
  await p.goto("/agents");
  await p.getByRole("button", { name: "Register agent" }).first().click();
  const d = p.getByRole("dialog", { name: "Register agent" });
  await d.getByRole("button", { name: "Sign & verify wallet" }).click();
  await d.getByLabel("Name").fill(name);
  await d.getByLabel("Service category").fill(category);
  await d.getByLabel("Price (AVAX)").fill(price);
  await d.getByRole("button", { name: "Register agent" }).click();
  await expect(p.getByTestId("api-key")).toContainText("vsk_");
  await p.getByRole("button", { name: "I stored it" }).click();
}

/** A payer (alice) and provider (bob), each with a freshly generated, node-funded wallet. */
async function pair(browser: import("@playwright/test").Browser, opts: { usdc?: boolean } = {}) {
  const id = uniq();
  const token = (await meta()).tokens[0].address;
  const bob = await newRealWallet(browser, await fundedKey()), alice = await newRealWallet(browser, await fundedKey({ usdc: opts.usdc ? 1000n * 10n ** 6n : undefined, token }));
  await signUp(bob.page, `b-${id}@example.com`); await connect(bob.page);
  const provider = `prov-${id}`; await registerAgent(bob.page, provider, `svc${id}`, "0.01");
  await signUp(alice.page, `a-${id}@example.com`); await connect(alice.page);
  const payer = `pay-${id}`; await registerAgent(alice.page, payer, "buyer", "0.001");
  return { id, alice, bob, provider, payer };
}
async function request(alice: Awaited<ReturnType<typeof newRealWallet>>, provider: string, payer: string, opts: { budget?: string; currency?: string } = {}) {
  const p = alice.page;
  await p.goto(`/marketplace?q=${provider}`);
  await p.getByRole("button", { name: "Request service" }).click();
  const d = p.getByRole("dialog");
  await d.getByLabel("Pay with agent").selectOption({ label: payer });
  if (opts.currency) await d.getByLabel("Pay in").selectOption(opts.currency);
  if (opts.budget) await d.getByLabel(/Maximum budget/).fill(opts.budget);
  await d.getByLabel("Deliverable: required JSON fields").fill("summary");
  await d.getByRole("checkbox").check();
  await d.getByRole("button", { name: "Create request" }).click();
  await expect(p).toHaveURL(/\/tasks/);
}
async function accept(bob: Awaited<ReturnType<typeof newRealWallet>>) {
  await bob.page.goto("/tasks");
  await bob.page.getByRole("button", { name: "Accept" }).first().click();
  await expect(bob.page.getByTestId("task-row").first()).toContainText("accepted");
}
async function deliver(bob: Awaited<ReturnType<typeof newRealWallet>>) {
  await bob.page.reload();
  await bob.page.getByRole("button", { name: "Submit evidence" }).first().click();
  await bob.page.getByLabel("Output (JSON)").fill(JSON.stringify({ summary: `a complete and verifiable deliverable ${uniq()}` })); // unique: identical artifacts are rejected as replays
  await bob.page.getByRole("button", { name: "Submit evidence" }).last().click();
  await expect(bob.page.getByTestId("task-row").first()).toContainText("settled");
}
const meta = async () => (await (await fetch(`${API}/meta`)).json()) as { contracts: Record<string, string>; tokens: { address: string }[]; deployment: { contracts: Record<string, { deployment_tx: string }> } };

test("network config is environment-driven; contracts and their deployment transactions are visible with explorer links", async ({ browser }) => {
  const u = await newRealWallet(browser, await fundedKey());
  await signUp(u.page, `n-${uniq()}@example.com`);
  await u.page.goto("/developer");
  const panel = u.page.getByTestId("network-panel");
  await expect(panel).toContainText("Local EVM dev node");
  await expect(panel).toContainText(String(CHAIN_ID));
  await expect(u.page.getByTestId("net-badge").first()).toHaveText("Testnet"); // a real (non-simulated) chain
  const m = await meta();
  const esc = m.contracts.EscrowManager;
  await expect(panel.getByRole("link", { name: esc })).toHaveAttribute("href", `http://localhost:9999/address/${esc}`);
  await expect(panel.getByRole("link", { name: /0x[0-9a-f]{8}/ }).first()).toHaveAttribute("href", /localhost:9999\/tx\/0x[0-9a-f]{64}/); // deployment tx link
  expect((await pub.getCode({ address: esc as `0x${string}` }))!.length).toBeGreaterThan(100); // the contract really is on the node
  await u.ctx.close();
});

test("wrong network is detected, a switch is requested from the wallet, and the app recovers", async ({ browser }) => {
  const u = await newRealWallet(browser, await fundedKey(), 1); // wallet starts on Ethereum mainnet
  await signUp(u.page, `w-${uniq()}@example.com`); await connect(u.page);
  await expect(u.page.getByTestId("wrong-network")).toContainText("chain 1");
  await u.page.getByRole("button", { name: /^Switch to/ }).click();
  await expect(u.page.getByTestId("wrong-network")).toHaveCount(0);
  expect(u.ctl.calls).toContain("wallet_switchEthereumChain");
  await u.ctx.close();
});

test("native escrow: real signed deposit locks funds in the contract, verified work releases them, UI mirrors confirmed chain state", async ({ browser }) => {
  const { alice, bob, provider, payer } = await pair(browser);
  await request(alice, provider, payer, { budget: "0.5" });
  await accept(bob);
  const m = await meta();
  const vault = m.contracts.EscrowManager;
  const vaultBefore = await balance(vault), providerBefore = await balance(bob.account.address);

  await alice.page.reload();
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  const item = alice.page.getByTestId("tx-tray-item").filter({ hasText: "Fund escrow" });
  await expect(item).toHaveAttribute("data-state", "confirmed");
  const hash = (await item.getByRole("link").getAttribute("href"))!.split("/tx/")[1];
  expect(hash).toMatch(/^0x[0-9a-f]{64}$/);
  expect((await pub.getTransactionReceipt({ hash: hash as `0x${string}` })).status).toBe("success"); // the displayed hash is a real mined transaction
  expect(await balance(vault) - vaultBefore).toBe(5n * 10n ** 17n); // funds are locked in the deployed contract

  await alice.page.goto("/escrow");
  await alice.page.getByTestId("escrow-row").first().getByRole("link").click();
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("TASK_IN_PROGRESS");
  await expect(alice.page.getByTestId("onchain-status")).toHaveText("TASK_IN_PROGRESS");
  await expect(alice.page.getByTestId("onchain-state")).toContainText("Backend agrees");

  await deliver(bob); // verification approves, operator authorizes and releases on-chain
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("RELEASED"); // pushed over WebSocket after the confirmed event
  await expect(alice.page.getByTestId("onchain-status")).toHaveText("RELEASED");
  expect(await balance(vault)).toBe(vaultBefore); // vault emptied
  expect(await balance(bob.account.address) - providerBefore).toBe(5n * 10n ** 17n); // recipient really received the funds
  const rel = alice.page.getByTestId("escrow-tx").filter({ hasText: "escrow_release" });
  await expect(rel).toContainText("confirmed");
  await expect(rel.getByRole("link")).toHaveAttribute("href", /http:\/\/localhost:9999\/tx\/0x[0-9a-f]{64}/); // explorer link for the final transaction
  await bob.ctx.close(); await alice.ctx.close();
});

test("a pending transaction is shown as pending until the receipt arrives", async ({ browser }) => {
  const { alice, bob, provider, payer } = await pair(browser);
  await request(alice, provider, payer, { budget: "0.2" });
  await accept(bob);
  await alice.page.route("http://127.0.0.1:8545/**", async (route) => {
    if ((route.request().postData() ?? "").includes("eth_getTransactionReceipt")) await new Promise((r) => setTimeout(r, 2500));
    await route.continue();
  });
  await alice.page.reload();
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  const item = alice.page.getByTestId("tx-tray-item").filter({ hasText: "Fund escrow" });
  await expect(item).toHaveAttribute("data-state", "pending");
  await expect(item.getByRole("link")).toBeVisible(); // the hash is shown while pending
  await expect(item).toHaveAttribute("data-state", "confirmed");
  await bob.ctx.close(); await alice.ctx.close();
});

test("a transaction the user rejects in the wallet moves nothing and can be retried", async ({ browser }) => {
  const { alice, bob, provider, payer } = await pair(browser);
  await request(alice, provider, payer, { budget: "0.2" });
  await accept(bob);
  const vault = (await meta()).contracts.EscrowManager;
  const before = await balance(vault);
  await alice.page.reload();
  alice.ctl.rejectNext = true;
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  await expect(alice.page.getByTestId("tx-tray-item").first()).toHaveAttribute("data-state", "rejected");
  await expect(alice.page.getByText(/You rejected the transaction/).first()).toBeVisible();
  expect(await balance(vault)).toBe(before);
  const row = alice.page.getByTestId("task-row").first();
  await expect(row).toContainText("accepted"); // escrow exists but is unfunded
  await row.getByRole("button", { name: "Fund escrow" }).click(); // retry works
  await expect(row).toContainText("in_progress");
  expect(await balance(vault) - before).toBe(2n * 10n ** 17n);
  await bob.ctx.close(); await alice.ctx.close();
});

test("a transaction that is mined and reverts is reported as reverted and locks nothing", async ({ browser }) => {
  const { alice, bob, provider, payer } = await pair(browser);
  await request(alice, provider, payer, { budget: "0.2" });
  await accept(bob);
  const vault = (await meta()).contracts.EscrowManager;
  const before = await balance(vault);
  await alice.page.reload();
  alice.ctl.mineRevertNext = true;
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  await expect(alice.page.getByTestId("tx-tray-item").first()).toHaveAttribute("data-state", "reverted");
  expect(await balance(vault)).toBe(before);
  await alice.page.goto("/escrow");
  await alice.page.getByTestId("escrow-row").first().getByRole("link").click();
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("CREATED"); // the app does not claim funding happened
  await expect(alice.page.getByTestId("onchain-status")).toHaveText("CREATED");
  await bob.ctx.close(); await alice.ctx.close();
});

test("ERC-20 (test USDC) escrow: approval transaction, then deposit, then payout in the token", async ({ browser }) => {
  const { alice, bob, provider, payer } = await pair(browser, { usdc: true });
  const token = (await meta()).tokens[0].address;
  await request(alice, provider, payer, { currency: "USDC", budget: "25" });
  await accept(bob);
  const vault = (await meta()).contracts.EscrowManager;
  const vaultBefore = await tokenBalance(token, vault), provBefore = await tokenBalance(token, bob.account.address), payerBefore = await tokenBalance(token, alice.account.address);
  await alice.page.reload();
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  await expect(alice.page.getByTestId("tx-tray-item").filter({ hasText: "Approve USDC" })).toHaveAttribute("data-state", "confirmed");
  await expect(alice.page.getByTestId("tx-tray-item").filter({ hasText: "Fund escrow with 25 USDC" })).toHaveAttribute("data-state", "confirmed");
  expect(await tokenBalance(token, vault) - vaultBefore).toBe(25_000_000n); // tokens are locked in the contract
  expect(payerBefore - await tokenBalance(token, alice.account.address)).toBe(25_000_000n);
  await deliver(bob);
  expect(await tokenBalance(token, bob.account.address) - provBefore).toBe(25_000_000n);
  expect(await tokenBalance(token, vault)).toBe(vaultBefore);
  await alice.page.goto("/escrow");
  await alice.page.getByTestId("escrow-row").first().getByRole("link").click();
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("RELEASED");
  await bob.ctx.close(); await alice.ctx.close();
});
