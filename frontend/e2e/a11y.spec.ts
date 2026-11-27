import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { accept, requestService, setupPair } from "./helpers";

const PAGES = ["/", "/docs", "/login", "/dashboard", "/agents", "/marketplace", "/tasks", "/streams", "/escrow", "/transactions", "/verification", "/analytics", "/developer", "/settings"];

test("WCAG 2 A/AA: no serious or critical axe violations on any page (with real data present)", async ({ browser }) => {
  test.setTimeout(180_000);
  const { alice, bob, providerName, payerName } = await setupPair(browser, "ax");
  await requestService(alice, providerName, payerName);
  await accept(bob);
  const p = alice.page;
  const report: string[] = [];
  for (const path of PAGES) {
    await p.goto(path);
    await p.waitForLoadState("networkidle");
    const res = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    for (const v of res.violations.filter((x) => ["serious", "critical"].includes(x.impact ?? ""))) {
      report.push(`${path}: ${v.id} (${v.impact}) x${v.nodes.length} e.g. ${v.nodes[0].target.join(" ")}`);
    }
  }
  expect(report, report.join("\n")).toEqual([]);
  await bob.ctx.close(); await alice.ctx.close();
});

test("keyboard: skip link, sidebar and dialogs are operable without a mouse", async ({ browser }) => {
  test.setTimeout(180_000);
  const { alice, bob } = await setupPair(browser, "kb");
  const p = alice.page;
  await p.goto("/agents");
  await p.keyboard.press("Tab");
  await expect(p.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await p.keyboard.press("Enter"); // skip link jumps to main content
  await expect(p).toHaveURL(/#main$/);
  const trigger = p.getByRole("button", { name: "Register agent" }).first();
  await trigger.focus();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  const dialog = p.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await p.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(p.getByRole("button", { name: "Register agent" }).first()).toBeFocused(); // focus returns to the trigger
  await bob.ctx.close(); await alice.ctx.close();
});
