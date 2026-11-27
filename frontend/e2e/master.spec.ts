import { expect, test } from "@playwright/test";
import http from "node:http";
import crypto from "node:crypto";
import { accept, connectWallet, newWalletUser, registerAgent, requestService, setupPair, signUp, uniq } from "./helpers";

test("landing page has the specified CTAs, no fabricated statistics, and public documentation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Launch Application" }).first()).toBeVisible();
  const docs = page.getByRole("link", { name: "Explore Documentation" }).first();
  await expect(docs).toBeVisible();
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  expect(text).not.toMatch(/\$\s?\d|\d+(\.\d+)?\s?[MK]\b|\d+%\s|partner|trusted by/i); // no invented volumes, percentages or partnerships
  await expect(page.getByText("Supported networks")).toBeVisible();
  await expect(page.getByText("Use cases")).toBeVisible();
  await docs.click();
  await expect(page).toHaveURL(/\/docs/);
  await expect(page.getByRole("heading", { name: "Payment lifecycle" })).toBeVisible();
});

test("XSS: hostile agent metadata renders as inert text and never executes", async ({ browser }) => {
  const { ctx, page } = await newWalletUser(browser);
  let dialogs = 0;
  page.on("dialog", async (d) => { dialogs++; await d.dismiss(); });
  await signUp(page, `x-${uniq()}@example.com`); await connectWallet(page);
  const evil = `<img src=x onerror=alert(1)>`;
  await registerAgent(page, { name: evil, category: "xss", price: "0.01", description: "<script>alert(2)</script>" });
  await page.goto("/marketplace");
  await expect(page.getByText(evil).first()).toBeVisible(); // visible literally
  await page.goto("/agents");
  await expect(page.getByRole("link", { name: evil })).toBeVisible();
  expect(await page.locator("img[src='x']").count()).toBe(0);
  expect(dialogs).toBe(0);
  await ctx.close();
});

test("notifications, audit trail, cancel escrow, pause/resume and the ledger through the UI", async ({ browser }) => {
  const { alice, bob, providerName, payerName } = await setupPair(browser, "m");
  await requestService(alice, providerName, payerName, { budget: "0.02", mode: "stream" });
  await accept(bob);
  await alice.page.reload();
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  await expect(alice.page.getByTestId("task-row").first()).toContainText("in_progress");

  // streams: duration cap, pause blocks usage, resume restores it, ledger shows the accrual
  await alice.page.goto("/streams");
  await alice.page.getByRole("button", { name: "Start stream" }).first().click();
  const sd = alice.page.getByRole("dialog", { name: "Start payment stream" });
  await sd.getByLabel("Funded streaming escrow").selectOption({ index: 1 });
  await sd.getByLabel("Authorized limit (AVAX)").fill("0.002");
  await sd.getByLabel("Rate (AVAX per unit)").fill("0.0001");
  await sd.getByLabel("Duration cap").selectOption("86400");
  await expect(sd.getByLabel("Token")).toBeDisabled();
  await sd.getByRole("button", { name: "Start stream" }).click();
  await alice.page.getByTestId("stream-row").getByRole("button").first().click();
  const det = alice.page.getByRole("dialog");
  await det.getByLabel(/Report usage/).fill("5");
  await det.getByRole("button", { name: "Record usage" }).click();
  await expect(det.getByTestId("consumed")).toContainText("0.0005");
  await det.getByRole("button", { name: "Pause" }).click();
  await expect(det.getByRole("button", { name: "Resume" })).toBeVisible();
  await det.getByRole("button", { name: "Record usage" }).click();
  await expect(alice.page.getByText(/stream is paused/i).first()).toBeVisible();
  await expect(det.getByTestId("consumed")).toContainText("0.0005");
  await det.getByRole("button", { name: "Resume" }).click();
  await det.getByRole("button", { name: "Record usage" }).click();
  await expect(det.getByTestId("consumed")).toContainText("0.001");
  await det.getByRole("button", { name: "Settle on-chain" }).click();
  await expect(det.getByTestId("ledger")).toContainText("on-chain settlement");
  await expect(det.getByTestId("ledger")).toContainText("off-chain usage");
  await det.getByRole("button", { name: "Close dialog" }).click();

  // notifications for the payer (escrow created) with an unread badge
  await alice.page.goto("/dashboard");
  await expect(alice.page.getByTestId("unread-count")).toBeVisible();
  await alice.page.getByRole("button", { name: /Notifications/ }).click();
  await expect(alice.page.getByRole("region", { name: "Notifications" })).toContainText("Escrow created");
  await alice.page.getByRole("button", { name: "Mark all read" }).click();
  await expect(alice.page.getByTestId("unread-count")).toHaveCount(0);

  // second task: cancel an unfunded escrow (no funds were ever held)
  await requestService(alice, providerName, payerName, { budget: "0.01" });
  await bob.page.goto("/tasks");
  await bob.page.getByTestId("task-row").first().getByRole("button", { name: "Accept" }).click();
  await alice.page.goto("/tasks");
  const requested = alice.page.getByTestId("task-row").filter({ hasText: "accepted" }).first();
  await expect(requested).toBeVisible();
  const api = await alice.page.evaluate(async () => { const t = sessionStorage.getItem("vs.session"); return t; });
  const taskId = (await requested.locator("td").first().textContent())!.replace("…", "");
  expect(api).toBeTruthy();
  // create the escrow without funding via the API, then cancel it in the UI
  const res = await alice.page.evaluate(async ({ token, prefix }) => {
    const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const tasks = await (await fetch("http://localhost:8000/api/v1/tasks?limit=100", { headers: h })).json();
    const t = tasks.items.find((x: { id: string; status: string }) => x.id.startsWith(prefix) && x.status === "accepted");
    const e = await (await fetch("http://localhost:8000/api/v1/escrows", { method: "POST", headers: h, body: JSON.stringify({ task_id: t.id }) })).json();
    return e.id as string;
  }, { token: api!, prefix: taskId });
  await alice.page.goto(`/escrow/${res}`);
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("CREATED");
  await expect(alice.page.getByTestId("vault-visual")).toContainText("awaiting deposit");
  await alice.page.getByRole("button", { name: "Cancel escrow" }).click();
  await expect(alice.page.getByTestId("status-badge").first()).toHaveText("CANCELLED");
  await expect(alice.page.getByTestId("vault-visual")).toContainText("cancelled");
  await expect(alice.page.getByTestId("audit-trail")).toContainText("escrow.cancel");
  await expect(alice.page.getByRole("button", { name: "Cancel escrow" })).toHaveCount(0);
  await bob.ctx.close(); await alice.ctx.close();
});

test("developer console: webhook delivery is signed, secret shown once, delivery log and error reference", async ({ browser }) => {
  const received: { sig: string; event: string; body: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => { received.push({ sig: String(req.headers["x-veristream-signature"]), event: String(req.headers["x-veristream-event"]), body }); res.writeHead(200); res.end("ok"); });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const { alice, bob, providerName, payerName } = await setupPair(browser, "w");
  const p = alice.page;
  await p.goto("/developer");
  await expect(p.getByTestId("error-reference")).toContainText("chain_reverted");
  await expect(p.getByTestId("contract-list")).toContainText("EscrowManager");
  await p.getByRole("button", { name: "Add webhook" }).click();
  await p.getByLabel("Endpoint URL").fill(`http://127.0.0.1:${port}/hook`);
  await p.getByRole("dialog").getByRole("button", { name: "Create webhook" }).click();
  const secret = (await p.getByTestId("webhook-secret").textContent())!.trim();
  expect(secret).toMatch(/^[0-9a-f]{64}$/);
  await p.getByRole("button", { name: "I stored it" }).click();
  await expect(p.getByTestId("webhook-row")).toContainText("127.0.0.1");
  await expect(p.getByText(secret)).toHaveCount(0); // never shown again

  await p.getByRole("button", { name: /Send test to/ }).click();
  await expect.poll(() => received.length, { timeout: 15000 }).toBeGreaterThan(0);
  const t = received[0];
  expect(t.event).toBe("webhook.test");
  expect(t.sig).toBe("sha256=" + crypto.createHmac("sha256", secret).update(t.body).digest("hex")); // receiver can authenticate it
  await p.getByRole("button", { name: "Deliveries" }).click();
  await expect(p.getByRole("table", { name: "Webhook deliveries" })).toContainText("webhook.test");
  await p.getByRole("button", { name: "Close dialog" }).click();

  // a real event reaches the receiver
  await requestService(alice, providerName, payerName);
  await accept(bob);
  await p.reload();
  await p.getByRole("button", { name: "Create & fund escrow" }).click();
  await expect.poll(() => received.some((r) => r.event === "escrow.created"), { timeout: 15000 }).toBeTruthy();
  p.on("dialog", (d) => d.accept());
  await p.goto("/developer");
  await p.getByRole("button", { name: /Delete webhook/ }).click();
  await expect(p.getByText("No webhooks configured.")).toBeVisible();
  server.close();
  await bob.ctx.close(); await alice.ctx.close();
});

test("settings: change password, mute notifications, reduce 3D preference", async ({ browser, page: _unused }) => {
  const { ctx, page } = await newWalletUser(browser);
  const email = `s-${uniq()}@example.com`;
  await signUp(page, email);
  await page.goto("/settings");
  await page.getByLabel("Current password").fill("correct-horse-battery");
  await page.getByLabel("New password").fill("a-brand-new-password-1");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed")).toBeVisible();
  await page.getByLabel("Escrow released").uncheck();
  await expect(page.getByLabel("Escrow released")).not.toBeChecked();
  await page.reload();
  await expect(page.getByLabel("Escrow released")).not.toBeChecked(); // persisted server-side
  await page.getByLabel("Reduce 3D visuals").check();
  await page.goto("/dashboard");
  await expect(page.getByTestId("network-fallback")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("[role=alert]:not(#__next-route-announcer__)")).toContainText(/invalid email or password/i); // old password is dead
  await page.getByLabel("Password").fill("a-brand-new-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await ctx.close();
});

test("agent hub: filter, edit, and dashboard shows wallet / pending verification / security events", async ({ browser }) => {
  const { ctx, page } = await newWalletUser(browser);
  await signUp(page, `h-${uniq()}@example.com`); await connectWallet(page);
  const name = `hub-${uniq()}`;
  await registerAgent(page, { name, category: "trading", price: "0.02" });
  await page.getByLabel("Search agents").fill("zzz-nothing");
  await expect(page.getByRole("link", { name })).toHaveCount(0);
  await page.getByLabel("Search agents").fill(name.slice(0, 8));
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("dialog").getByLabel("Description").fill("Edited description");
  await page.getByRole("dialog").getByLabel("Spending limit per task (AVAX, optional)").fill("0.5");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Edited description")).toBeVisible();
  await expect(page.getByText("0.5 AVAX")).toBeVisible();
  await expect(page.getByTestId("audit-trail")).toContainText("agent.update");
  await page.goto("/dashboard");
  await expect(page.getByTestId("pending-verification")).toHaveText("0");
  await expect(page.getByTestId("wallet-balance")).toContainText("simulated");
  await expect(page.getByTestId("security-events")).toContainText("wallet.verified");
  await expect(page.getByTestId("net-badge").first()).toHaveText("Simulated");
  await ctx.close();
});

test("analytics filters and transactions explorer fields", async ({ browser }) => {
  const { alice, bob, providerName, payerName } = await setupPair(browser, "an");
  await requestService(alice, providerName, payerName, { fields: "summary" });
  await accept(bob);
  await alice.page.reload();
  await alice.page.getByRole("button", { name: "Create & fund escrow" }).click();
  await bob.page.reload();
  await bob.page.getByRole("button", { name: "Submit evidence" }).first().click();
  await bob.page.getByLabel("Output (JSON)").fill('{"summary": "complete and verifiable deliverable text"}');
  await bob.page.getByRole("button", { name: "Submit evidence" }).last().click();
  await expect(bob.page.getByTestId("task-row").first()).toContainText("settled");

  const p = alice.page;
  await p.goto("/analytics");
  await expect(p.getByTestId("success-rate")).toHaveText("100%");
  await expect(p.getByTestId("escrow-perf")).toHaveText("100%");
  await expect(p.getByTestId("avg-settle")).not.toHaveText("n/a");
  await p.getByLabel("Agent filter").selectOption({ label: payerName });
  await expect(p.getByTestId("success-rate")).toHaveText("100%");
  await p.getByLabel("Date range").selectOption("7");
  await expect(p.getByTestId("success-rate")).toHaveText("100%");

  await p.goto("/transactions");
  const row = p.getByTestId("tx-row").filter({ hasText: "escrow_release" });
  await expect(row).toContainText("AVAX");
  await expect(row.getByTestId("net-badge")).toHaveText("Simulated");
  await row.getByRole("button", { name: "escrow_release" }).click();
  await expect(p.getByTestId("tx-detail")).toContainText("Receiver");
  await expect(p.getByTestId("tx-detail")).toContainText("escrow release");
  await bob.ctx.close(); await alice.ctx.close();
});
