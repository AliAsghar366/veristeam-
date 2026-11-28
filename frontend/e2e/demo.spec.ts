import { expect, test, type Browser } from "@playwright/test";

/** Demo accounts (backend DEMO_ACCOUNTS=true on the simulated chain): one-click sign-in, agents already registered,
 *  and the whole payment lifecycle works with no wallet extension in the browser. */
async function demo(browser: Browser, persona: "payer" | "provider" | "admin") {
  const ctx = await browser.newContext(); // deliberately no injected wallet
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByTestId(`demo-${persona}`).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return { ctx, page };
}

test("login page offers the three demo accounts and each one signs in", async ({ browser }) => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto("/login");
  const panel = page.getByTestId("demo-accounts");
  await expect(panel).toContainText("Continue as Alice");
  await expect(panel).toContainText("Continue as Bob");
  await expect(panel).toContainText("Continue as Admin");
  await ctx.close();

  const bob = await demo(browser, "provider");
  await bob.page.goto("/agents");
  for (const name of ["orion-research", "helix-compute", "ledger-data", "quant-trader", "sentinel-verify"]) await expect(bob.page.getByRole("link", { name })).toBeVisible();
  await bob.ctx.close();

  const admin = await demo(browser, "admin");
  await admin.page.goto("/settings");
  await expect(admin.page.getByText("demo.admin@example.com").first()).toBeVisible();
  await admin.ctx.close();
});

test("demo payer and provider complete a verified payment without a wallet extension", async ({ browser }) => {
  const alice = await demo(browser, "payer"), bob = await demo(browser, "provider");
  await expect(alice.page.getByTestId("kpi-settlements")).not.toHaveText("0"); // seeded history is real data from the API
  const before = Number(await alice.page.getByTestId("kpi-settlements").textContent());

  await alice.page.goto("/marketplace?q=ledger-data");
  await alice.page.getByTestId("provider-card").filter({ hasText: "ledger-data" }).getByRole("button", { name: "Request service" }).click();
  const dlg = alice.page.getByRole("dialog");
  await dlg.getByLabel("Pay with agent").selectOption({ label: "atlas-buyer" });
  await dlg.getByLabel("Deliverable: required JSON fields").fill("rows");
  await dlg.getByRole("checkbox").check();
  await dlg.getByRole("button", { name: "Create request" }).click();
  await expect(alice.page).toHaveURL(/\/tasks/);

  await bob.page.goto("/tasks");
  const bobRow = bob.page.getByTestId("task-row").first();
  await bobRow.getByRole("button", { name: "Accept" }).click();
  await expect(bobRow).toContainText("accepted");

  await alice.page.reload();
  const row = alice.page.getByTestId("task-row").first();
  await row.getByRole("button", { name: "Create & fund escrow" }).click(); // the simulated chain stands in for the wallet
  await expect(row).toContainText("in_progress");
  await row.getByRole("link", { name: "Escrow", exact: true }).click();
  await expect(alice.page.getByTestId("vault-visual")).toContainText("funds locked");

  await bob.page.reload();
  await bob.page.getByTestId("task-row").first().getByRole("button", { name: "Submit evidence" }).click();
  await bob.page.getByLabel("Output (JSON)").fill(JSON.stringify({ rows: [Date.now(), 2, 3] }));
  await bob.page.getByRole("button", { name: "Submit evidence" }).last().click();
  await expect(bob.page.getByTestId("task-row").first()).toContainText("settled");

  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("RELEASED");
  await expect(alice.page.getByTestId("vault-visual")).toContainText("released to provider");
  await alice.page.goto("/dashboard");
  await expect(alice.page.getByTestId("kpi-settlements")).toHaveText(String(before + 1));
  await alice.ctx.close(); await bob.ctx.close();
});
