import { expect, test } from "@playwright/test";
import { connectWallet, newWalletUser, registerAgent, signUp, uniq } from "./helpers";

test("payment stream: off-chain accounting vs on-chain settlement, limits and stop", async ({ browser }) => {
  const id = uniq();
  const bob = await newWalletUser(browser), alice = await newWalletUser(browser);
  await signUp(bob.page, `sb-${id}@example.com`); await connectWallet(bob.page);
  await registerAgent(bob.page, { name: `compute-${id}`, category: `compute${id}`, price: "0.0001" });
  await signUp(alice.page, `sa-${id}@example.com`); await connectWallet(alice.page);
  await registerAgent(alice.page, { name: `payer-${id}`, category: "buyer", price: "0.001" });

  await alice.page.goto(`/marketplace?q=compute-${id}`);
  await alice.page.getByRole("button", { name: "Request service" }).click();
  const dlg = alice.page.getByRole("dialog");
  await dlg.getByLabel("Pay with agent").selectOption({ label: `payer-${id}` });
  await dlg.getByLabel("Maximum budget (AVAX)").fill("0.02");
  await dlg.getByLabel("Payment").selectOption("stream");
  await dlg.getByRole("checkbox").check();
  await dlg.getByRole("button", { name: "Create request" }).click();
  await expect(alice.page).toHaveURL(/\/tasks/);

  await bob.page.goto("/tasks");
  await bob.page.getByRole("button", { name: "Accept" }).click();
  await alice.page.reload();
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  await expect(alice.page.getByTestId("task-row").first()).toContainText("in_progress");

  await alice.page.goto("/streams");
  await alice.page.getByRole("button", { name: "Start stream" }).first().click();
  const sd = alice.page.getByRole("dialog", { name: "Start payment stream" });
  await sd.getByLabel("Funded streaming escrow").selectOption({ index: 1 });
  await sd.getByLabel("Authorized limit (AVAX)").fill("0.001");
  await sd.getByLabel("Rate (AVAX per unit)").fill("0.0001");
  await sd.getByRole("button", { name: "Start stream" }).click();
  await expect(alice.page.getByTestId("stream-row")).toContainText("active");

  await alice.page.getByTestId("stream-row").getByRole("button").first().click();
  const det = alice.page.getByRole("dialog");
  await expect(det.getByText("OFF-CHAIN ACCOUNTING")).toBeVisible();
  await expect(det.getByText("ON-CHAIN SETTLEMENT")).toBeVisible();
  await det.getByLabel(/Report usage/).fill("6");
  await det.getByRole("button", { name: "Record usage" }).click();
  await expect(det.getByTestId("consumed")).toContainText("0.0006");
  await expect(det.getByTestId("remaining")).toContainText("0.0004");
  await expect(det.getByTestId("settled")).toContainText("0 "); // nothing settled on-chain yet

  await det.getByLabel(/Report usage/).fill("6"); // would exceed the authorized limit
  await det.getByRole("button", { name: "Record usage" }).click();
  await expect(alice.page.getByText(/exceed the authorized limit/i).first()).toBeVisible();
  await expect(det.getByTestId("consumed")).toContainText("0.0006"); // unchanged

  await det.getByRole("button", { name: "Settle on-chain" }).click();
  await expect(det.getByTestId("settled")).toContainText("0.0006");
  await det.getByRole("button", { name: "Stop stream" }).click();
  await expect(alice.page.getByTestId("stream-row")).toContainText("stopped");
  await bob.ctx.close(); await alice.ctx.close();
});
