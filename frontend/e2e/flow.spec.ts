import { expect, test } from "@playwright/test";
import { connectWallet, newWalletUser, registerAgent, signUp, uniq } from "./helpers";

test("full agent-to-agent payment lifecycle through the UI against the real backend", async ({ browser }) => {
  const id = uniq();
  const bob = await newWalletUser(browser);
  const alice = await newWalletUser(browser);

  // --- provider registers (wallet connection is separate from sign-in; wallet is verified by signature)
  await signUp(bob.page, `bob-${id}@example.com`);
  await expect(bob.page.getByTestId("live-indicator")).toContainText("live"); // WebSocket authenticated
  await connectWallet(bob.page);
  const bobKey = await registerAgent(bob.page, { name: `researcher-${id}`, category: `research${id}`, price: "0.01", description: "Research provider" });
  expect(bobKey.startsWith("vsk_")).toBeTruthy();

  // --- payer registers
  await signUp(alice.page, `alice-${id}@example.com`);
  await connectWallet(alice.page);
  await registerAgent(alice.page, { name: `buyer-${id}`, category: "buyer", price: "0.001" });

  // --- payer discovers the provider and requests a service
  await alice.page.goto(`/marketplace?q=researcher-${id}`);
  const card = alice.page.getByTestId("provider-card").filter({ hasText: `researcher-${id}` });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Request service" }).click();
  const dlg = alice.page.getByRole("dialog");
  await dlg.getByLabel("Pay with agent").selectOption({ label: `buyer-${id}` });
  await dlg.getByRole("button", { name: "Create request" }).click();
  await expect(dlg.getByRole("alert").first()).toContainText("confirm"); // must confirm terms first
  await dlg.getByRole("checkbox").check();
  await dlg.getByRole("button", { name: "Create request" }).click();
  await expect(alice.page).toHaveURL(/\/tasks/);
  await expect(alice.page.getByTestId("task-row")).toContainText("requested");

  // --- provider accepts
  await bob.page.goto("/tasks");
  const bobRow = bob.page.getByTestId("task-row").first();
  await bobRow.getByRole("button", { name: "Accept" }).click();
  await expect(bobRow).toContainText("accepted");

  // --- payer creates + funds escrow (simulated wallet in mock chain mode)
  await alice.page.reload();
  const aRow = alice.page.getByTestId("task-row").first();
  await expect(aRow).toContainText("accepted");
  await aRow.getByRole("button", { name: "Create & fund escrow" }).click();
  await expect(aRow).toContainText("in_progress");
  await aRow.getByRole("link", { name: "Escrow", exact: true }).click();
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("TASK_IN_PROGRESS");
  await expect(alice.page.getByText("0.01").first()).toBeVisible();

  // --- provider submits evidence; backend verifies and settles
  await bob.page.reload();
  await bob.page.getByTestId("task-row").first().getByRole("button", { name: "Submit evidence" }).click();
  await bob.page.getByLabel("Output (JSON)").fill('{"summary": "A thorough and verifiable summary of agent payments."}');
  await bob.page.getByRole("button", { name: "Submit evidence" }).last().click();
  await expect(bob.page.getByTestId("task-row").first()).toContainText("settled");

  // --- payer sees confirmed settlement everywhere, including pushed over WebSocket
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("RELEASED"); // live update, no reload
  await expect(alice.page.getByText("Escrow released").first()).toBeVisible(); // realtime toast
  await expect(alice.page.getByTestId("escrow-tx").filter({ hasText: "escrow_release" })).toContainText("confirmed");

  await alice.page.goto("/verification");
  await expect(alice.page.getByTestId("verification-row")).toContainText("verified");
  await alice.page.getByRole("button", { name: /ver_/ }).click();
  await expect(alice.page.getByTestId("verification-detail")).toContainText("artifact_not_replayed");

  await alice.page.goto("/transactions");
  await expect(alice.page.getByTestId("tx-row").filter({ hasText: "escrow_release" })).toContainText("confirmed");

  await alice.page.goto("/dashboard");
  await expect(alice.page.getByTestId("kpi-settlements")).toHaveText("1");
  await expect(alice.page.getByTestId("kpi-total-payments")).toContainText("0.01");
  await expect(alice.page.getByTestId("payment-flow")).toContainText("settled");

  await alice.page.goto("/analytics");
  await expect(alice.page.getByTestId("success-rate")).toHaveText("100%");

  await bob.ctx.close(); await alice.ctx.close();
});

test("rejected deliverable withholds payment and the refund/dispute states are honest", async ({ browser }) => {
  const id = uniq();
  const bob = await newWalletUser(browser), alice = await newWalletUser(browser);
  await signUp(bob.page, `b2-${id}@example.com`); await connectWallet(bob.page);
  await registerAgent(bob.page, { name: `prov-${id}`, category: `data${id}`, price: "0.01" });
  await signUp(alice.page, `a2-${id}@example.com`); await connectWallet(alice.page);
  await registerAgent(alice.page, { name: `pay-${id}`, category: "buyer", price: "0.001" });

  await alice.page.goto(`/marketplace?q=prov-${id}`);
  await alice.page.getByRole("button", { name: "Request service" }).click();
  const dlg = alice.page.getByRole("dialog");
  await dlg.getByLabel("Pay with agent").selectOption({ label: `pay-${id}` });
  await dlg.getByLabel("Deliverable: required JSON fields").fill("answer");
  await dlg.getByRole("checkbox").check();
  await dlg.getByRole("button", { name: "Create request" }).click();
  await expect(alice.page).toHaveURL(/\/tasks/);

  await bob.page.goto("/tasks");
  await bob.page.getByRole("button", { name: "Accept" }).click();
  await alice.page.reload();
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  await alice.page.getByTestId("task-row").first().getByRole("link", { name: "Escrow", exact: true }).click();

  await bob.page.reload();
  await bob.page.getByRole("button", { name: "Submit evidence" }).first().click();
  await bob.page.getByLabel("Output (JSON)").fill('{"wrong": "shape"}');
  await bob.page.getByRole("button", { name: "Submit evidence" }).last().click();
  await expect(bob.page.getByTestId("task-row").first()).toContainText("rejected");

  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("REJECTED");
  await expect(alice.page.getByTestId("alt-state")).toContainText("rejected");
  // payer can open a dispute (refund is blocked by the provider's dispute window)
  await alice.page.getByRole("button", { name: "Request refund" }).click();
  await expect(alice.page.getByText(/dispute window is still open/i).first()).toBeVisible();
  await alice.page.getByRole("button", { name: "Open dispute" }).click();
  await alice.page.getByLabel(/Reason/).fill("Deliverable does not match the criteria");
  await alice.page.getByRole("dialog").getByRole("button", { name: "Open dispute" }).click();
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("DISPUTED");

  await alice.page.goto("/verification");
  await alice.page.getByRole("button", { name: /ver_/ }).click();
  await expect(alice.page.getByTestId("verification-detail")).toContainText("required_fields");
  await bob.ctx.close(); await alice.ctx.close();
});
