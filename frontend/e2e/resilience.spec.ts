import { expect, test } from "@playwright/test";
import { connectWallet, newWalletUser, signUp, uniq } from "./helpers";

test("route protection, bad credentials and session handling", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password").fill("not-a-real-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("[role=alert]:not(#__next-route-announcer__)")).toContainText(/invalid email or password/i);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("[role=alert]:not(#__next-route-announcer__)").first()).toContainText("At least 10");
  await signUp(page, `s-${uniq()}@example.com`);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/agents");
  await expect(page).toHaveURL(/\/login/);
});

test("empty, loading and error states; API outage recovers on retry", async ({ browser }) => {
  const { ctx, page } = await newWalletUser(browser);
  await signUp(page, `e-${uniq()}@example.com`);
  await page.goto("/escrow");
  await expect(page.getByText("No escrows yet")).toBeVisible();
  await page.goto("/streams");
  await expect(page.getByText("No streams yet")).toBeVisible();
  await page.goto("/agents");
  await expect(page.getByText("No agents yet")).toBeVisible();

  let down = true;
  await page.route("**/api/v1/escrows**", (r) => (down ? r.abort() : r.continue()));
  await page.goto("/escrow");
  await expect(page.locator("[role=alert]:not(#__next-route-announcer__)")).toContainText(/cannot reach/i);
  down = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("No escrows yet")).toBeVisible();
  await ctx.close();
});

test("no wallet installed: honest messaging, wallet-gated actions blocked", async ({ browser }) => {
  const { ctx, page } = await newWalletUser(browser, { wallet: false });
  await signUp(page, `nw-${uniq()}@example.com`);
  await expect(page.getByRole("button", { name: "Install a wallet" })).toBeVisible();
  await page.goto("/agents");
  await page.getByRole("button", { name: "Register agent" }).first().click();
  await expect(page.getByRole("button", { name: "No wallet detected" })).toBeVisible();
  await ctx.close();
});

test("wallet connection does not create a trusted session", async ({ browser }) => {
  const { ctx, page } = await newWalletUser(browser);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Autonomous Agents/ })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/); // a connected-capable browser still needs an app login
  await signUp(page, `w-${uniq()}@example.com`);
  await connectWallet(page);
  await page.getByRole("button", { name: "Disconnect wallet" }).click();
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
  await ctx.close();
});

test("3D network has a static fallback when WebGL is unavailable, and renders 3D otherwise", async ({ browser }) => {
  const a = await newWalletUser(browser, { noWebgl: true });
  await signUp(a.page, `g-${uniq()}@example.com`);
  await expect(a.page.getByTestId("network-fallback")).toBeVisible();
  await expect(a.page.getByRole("link", { name: "Start Streaming →" })).toBeVisible(); // dashboard still fully usable
  await a.ctx.close();
  const b = await newWalletUser(browser);
  await signUp(b.page, `g3-${uniq()}@example.com`);
  await expect(b.page.getByTestId("agent-network")).toHaveAttribute("data-mode", "3d");
  await expect(b.page.locator("[data-testid=agent-network] canvas")).toBeVisible();
  await b.ctx.close();
});

test("responsive: mobile navigation and no horizontal overflow", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await signUp(page, `m-${uniq()}@example.com`);
  await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.getByRole("link", { name: "Marketplace" }).click();
  await expect(page).toHaveURL(/\/marketplace/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await ctx.close();
});
