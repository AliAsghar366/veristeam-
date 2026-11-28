// Regenerates documentation/screenshots from a running demo stack (real UI, real backend, simulated chain).
//   python scripts/run_demo.py            (repo root, terminal 1)
//   npm run dev                           (frontend, terminal 2)
//   node scripts/screenshots.mjs          (frontend, terminal 3)   [WEB=http://localhost:3000 by default; PW_CHANNEL=msedge for GPU rendering]
// It signs in with the demo accounts, walks one payment far enough to have something on every page, and saves PNGs.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = process.env.WEB ?? "http://localhost:3000";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../documentation/screenshots");
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const want = (name) => only.length === 0 || only.includes(name);

// PW_CHANNEL=msedge|chrome uses an installed browser with the real GPU (sharper 3D); default is Playwright's Chromium with software GL.
const CHANNEL = process.env.PW_CHANNEL;
const browser = await chromium.launch(CHANNEL
  ? { channel: CHANNEL, args: ["--ignore-gpu-blocklist", "--enable-gpu"] }
  : { args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
async function persona(name, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.getByTestId(`demo-${name}`).click();
  await page.waitForURL(/dashboard/);
  return { ctx, page };
}
const settle = (page, ms = 2500) => page.waitForTimeout(ms); // let the 3D scene load its HDRI and animate into place
async function shot(page, name, opts = {}) {
  if (!want(name)) return;
  await page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
  console.log("saved", name);
}

// --- public pages
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(WEB); await settle(page, 6000);
  await shot(page, "landing");
  await shot(page, "hero-3d", { clip: { x: 760, y: 90, width: 660, height: 600 } });
  await page.goto(`${WEB}/login`); await page.getByTestId("demo-accounts").waitFor(); await settle(page, 600);
  await shot(page, "login-demo");
  await ctx.close();
}

// --- provider (Bob): five agents, one per category, around the blockchain core
const bob = await persona("provider");
await settle(bob.page, 6000);
await shot(bob.page, "dashboard");
await shot(bob.page, "network-3d", { clip: await bob.page.getByTestId("agent-network").boundingBox() });
await bob.page.goto(`${WEB}/agents`); await settle(bob.page, 1200);
await shot(bob.page, "agents");

// --- payer (Alice): request -> accept -> fund, stopping while funds are locked
const alice = await persona("payer");
await alice.page.goto(`${WEB}/marketplace`); await alice.page.getByTestId("provider-card").first().waitFor(); await settle(alice.page, 800);
await shot(alice.page, "marketplace");
await alice.page.getByTestId("provider-card").filter({ hasText: "orion-research" }).getByRole("button", { name: "Request service" }).click();
const dlg = alice.page.getByRole("dialog");
await dlg.getByLabel("Pay with agent").selectOption({ label: "atlas-buyer" });
await dlg.getByLabel("Deliverable: required JSON fields").fill("summary");
await dlg.getByRole("checkbox").check(); await settle(alice.page, 400);
await shot(alice.page, "request-service");
await dlg.getByRole("button", { name: "Create request" }).click();
await alice.page.waitForURL(/tasks/);
await bob.page.goto(`${WEB}/tasks`);
await bob.page.getByTestId("task-row").first().getByRole("button", { name: "Accept" }).click();
await bob.page.getByTestId("task-row").first().getByText("accepted").waitFor();
await alice.page.reload();
const row = alice.page.getByTestId("task-row").first();
await row.getByRole("button", { name: "Create & fund escrow" }).click();
await row.getByText("in_progress").waitFor(); await settle(alice.page, 600);
await shot(alice.page, "tasks");
await row.getByRole("link", { name: "Escrow", exact: true }).click();
await alice.page.getByTestId("vault-visual").waitFor(); await settle(alice.page, 5000);
await shot(alice.page, "escrow-detail");
await shot(alice.page, "vault-locked", { clip: await alice.page.getByTestId("vault-visual").boundingBox() });

// --- provider delivers; verification passes; escrow releases
await bob.page.reload();
await bob.page.getByTestId("task-row").first().getByRole("button", { name: "Submit evidence" }).click();
await bob.page.getByLabel("Output (JSON)").fill(JSON.stringify({ summary: `Escrow-backed agent payments settle only after the deliverable verifies. Run ${Date.now()}.` })) // unique per run: a replayed artifact is rejected;
await bob.page.getByRole("button", { name: "Submit evidence" }).last().click();
await bob.page.getByTestId("task-row").first().getByText("settled").waitFor();
await alice.page.getByTestId("status-badge").first().getByText("RELEASED").waitFor(); await settle(alice.page, 4000);
await shot(alice.page, "escrow-released");
await shot(alice.page, "vault-open", { clip: await alice.page.getByTestId("vault-visual").boundingBox() });

await alice.page.goto(`${WEB}/verification`);
await alice.page.getByRole("button", { name: /ver_/ }).first().click();
await alice.page.getByTestId("shield-visual").waitFor(); await settle(alice.page, 5000);
await shot(alice.page, "verification");
await shot(alice.page, "shield-verified", { clip: await alice.page.getByTestId("shield-visual").boundingBox() });
await alice.page.keyboard.press("Escape");
for (const [route, name] of [["transactions", "transactions"], ["streams", "streams"], ["analytics", "analytics"], ["developer", "developer"]]) {
  await alice.page.goto(`${WEB}/${route}`); await settle(alice.page, 2500);
  await shot(alice.page, name);
}
await alice.page.goto(`${WEB}/dashboard`); await settle(alice.page, 6000);
await shot(alice.page, "dashboard-payer");

// --- mobile
{
  const m = await persona("payer", { width: 390, height: 844 });
  await settle(m.page, 5000);
  await shot(m.page, "dashboard-mobile");
  await m.ctx.close();
}
await browser.close();
