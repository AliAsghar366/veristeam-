// Records the silent, captioned end-to-end demo (about 3 minutes) from a running demo stack.
//   python scripts/run_demo.py                    (repo root; fresh database every start)
//   npm run build && npm run start                (frontend)
//   PW_CHANNEL=msedge node scripts/demo-video.mjs (frontend)  ->  documentation/demo/veristream-demo.webm
// Everything on screen is the real UI talking to the real backend on the simulated chain. The only things added for the
// recording are an overlay (captions, persona chip, title cards) and a drawn cursor, because headless video has no pointer.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = process.env.WEB ?? "http://localhost:3000";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, "../../documentation/demo");
const RAW = path.join(OUT, ".raw");
fs.mkdirSync(RAW, { recursive: true });
const SIZE = { width: 1440, height: 810 };
const CHANNEL = process.env.PW_CHANNEL;

const browser = await chromium.launch(CHANNEL
  ? { channel: CHANNEL, args: ["--ignore-gpu-blocklist", "--enable-gpu"] }
  : { args: ["--no-sandbox", "--ignore-gpu-blocklist", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1, recordVideo: { dir: RAW, size: SIZE } });

// ---- overlay: lives on <html> (outside React's tree) and restores itself from sessionStorage after every full page load
await ctx.addInitScript(() => {
  const KEY = "__demo_state";
  const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
  const apply = () => {
    const s = read(), $ = (id) => document.getElementById(id);
    if (!$("__demo")) return;
    $("__cap").style.opacity = s.text ? "1" : "0";
    $("__step").textContent = s.step ?? ""; $("__step").style.display = s.step ? "inline-block" : "none";
    $("__text").textContent = s.text ?? "";
    $("__who").style.display = s.who ? "inline-block" : "none"; $("__who").textContent = s.who ?? "";
    $("__who").style.background = s.whoColor ?? "#4F46E5";
    $("__card").style.opacity = s.card ? "1" : "0"; if (s.card) $("__card").innerHTML = s.card;
    if (s.x != null) { $("__cur").style.left = s.x + "px"; $("__cur").style.top = s.y + "px"; }
  };
  window.__demo = (patch) => { sessionStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })); apply(); };
  const mount = () => {
    if (document.getElementById("__demo")) return;
    const root = document.createElement("div"); root.id = "__demo";
    root.innerHTML = `
      <style>
        #__demo, #__demo * { box-sizing: border-box; font-family: Inter, "Segoe UI", system-ui, sans-serif; }
        #__demo { position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; }
        #__cap { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); max-width: 1180px; display: flex; align-items: center; gap: 12px;
          padding: 12px 20px; border-radius: 16px; background: rgba(7,10,24,.92); border: 1px solid rgba(165,180,252,.45); color: #F8FAFC;
          font-size: 20px; line-height: 1.35; font-weight: 500; box-shadow: 0 12px 40px rgba(0,0,0,.55); transition: opacity .35s; opacity: 0; }
        #__step { flex: none; padding: 3px 10px; border-radius: 999px; background: linear-gradient(90deg,#3B82F6,#8B5CF6); font-size: 13px; font-weight: 700; letter-spacing: .04em; }
        #__who { flex: none; padding: 4px 12px; border-radius: 999px; color: #fff; font-size: 13px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; white-space: nowrap; }
        #__cur { position: absolute; left: -40px; top: -40px; width: 22px; height: 22px; margin: -3px 0 0 -3px; transition: left .05s linear, top .05s linear; }
        #__cur svg { filter: drop-shadow(0 2px 3px rgba(0,0,0,.6)); }
        #__cur.down::after { content: ""; position: absolute; left: -10px; top: -10px; width: 32px; height: 32px; border-radius: 50%; border: 2px solid #22D3EE; animation: __ring .45s ease-out forwards; }
        @keyframes __ring { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.5); opacity: 0; } }
        #__card { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; color: #F8FAFC; transition: opacity .6s; opacity: 0;
          background: radial-gradient(900px 500px at 30% 20%, #312E81 0%, transparent 60%), radial-gradient(700px 500px at 80% 80%, #0E7490 0%, transparent 55%), #070A18; }
        #__card h1 { margin: 0 0 14px; font-size: 62px; font-weight: 800; letter-spacing: -.02em; }
        #__card h1 span { background: linear-gradient(90deg,#60A5FA,#A78BFA,#22D3EE); -webkit-background-clip: text; color: transparent; }
        #__card p { margin: 6px 0; font-size: 24px; color: #CBD5E1; }
        #__card .team { margin-top: 30px; font-size: 19px; color: #A5B4FC; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; }
        #__card .small { font-size: 17px; color: #94A3B8; }
      </style>
      <div id="__cap"><b id="__who"></b><b id="__step"></b><span id="__text"></span></div>
      <div id="__card"></div>
      <div id="__cur"><svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2l15 8-6.5 1.8L9.5 19z" fill="#fff" stroke="#0B1026" stroke-width="1.4" stroke-linejoin="round"/></svg></div>`;
    document.documentElement.appendChild(root);
    apply();
  };
  document.addEventListener("mousemove", (e) => { const c = document.getElementById("__cur"); if (c) { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; } window.__demo?.({ x: e.clientX, y: e.clientY }); }, true);
  document.addEventListener("mousedown", () => { const c = document.getElementById("__cur"); if (c) { c.classList.remove("down"); void c.offsetWidth; c.classList.add("down"); } }, true);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  new MutationObserver(() => { if (document.documentElement && !document.getElementById("__demo") && document.body) mount(); }).observe(document, { childList: true, subtree: false });
});

const page = await ctx.newPage();
const t0 = Date.now();
const elapsed = () => (Date.now() - t0) / 1000;
const hold = (ms) => page.waitForTimeout(ms);
/** Pace the film: wait until `sec` seconds since the start (no-op if the section already ran long). */
const until = async (sec, label) => { const left = sec - elapsed(); console.log(`${label.padEnd(22)} done at ${elapsed().toFixed(1)}s (target ${sec}s)`); if (left > 0) await hold(left * 1000); };
const demo = (patch) => page.evaluate((p) => window.__demo?.(p), patch);
let stepNo = 0;
const say = (text, { step = true } = {}) => demo({ text, step: step ? `STEP ${++stepNo}` : "" });
const PERSONA = { payer: ["Alice · payer", "#2563EB"], provider: ["Bob · provider", "#7C3AED"], none: ["", ""] };
const who = (p) => demo({ who: PERSONA[p][0], whoColor: PERSONA[p][1] });
const card = (html) => demo({ card: html });

async function glide(loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  if (b) await page.mouse.move(b.x + Math.min(b.width / 2, 160), b.y + b.height / 2, { steps: 22 });
  await hold(280);
}
async function click(loc) { await glide(loc); await loc.click(); await hold(350); }
async function type(loc, text) { await glide(loc); await loc.fill(""); await loc.pressSequentially(text, { delay: 28 }); await hold(250); }
async function choose(loc, option) { await glide(loc); await loc.selectOption(option); await hold(450); }
async function scrollTo(y, ms = 1100) { await page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), y); await hold(ms); }
async function nav(name) { await click(page.getByRole("navigation").getByRole("link", { name, exact: true })); }
async function signInAs(persona) {
  if (!/\/login/.test(page.url())) {
    const out = page.getByRole("button", { name: "Sign out" });
    if (await out.count()) await click(out);
    await page.goto(`${WEB}/login`);
  }
  await who("none");
  await page.getByTestId("demo-accounts").waitFor();
  await click(page.getByTestId(`demo-${persona}`));
  await page.waitForURL(/dashboard/);
  await who(persona);
}
/** A task row pinned by its id, so it stays addressable while its status changes. */
async function taskRow(service, status) {
  const row = page.getByTestId("task-row").filter({ hasText: service }).filter({ hasText: status }).first();
  await row.waitFor();
  const id = (await row.locator("td").first().textContent()).replace("…", "").trim();
  return page.getByTestId("task-row").filter({ hasText: id });
}

// ------------------------------------------------------------------ A. title
await page.goto(WEB);
await card(`<div><h1>Veri<span>Stream</span></h1><p>Pay as agents work. Trust what agents deliver.</p><p class="small">Escrow, metered payment streams and verified settlement for autonomous AI agents</p><div class="team">Guardians of the Gits · Asghar &amp; Fatima</div></div>`);
await until(5, "A title");
await card("");

// ------------------------------------------------------------------ B. landing
await say("AI agents need to pay each other, but neither side can trust the other. VeriStream puts a contract in the middle.", { step: false });
await page.mouse.move(1080, 420, { steps: 20 });
await hold(5200);
await scrollTo(840); await say("One lifecycle: register, request, escrow, execute, verify, settle. Every step is visible.", { step: false });
await hold(3600);
await scrollTo(0, 900);
await until(18, "B landing");

// ------------------------------------------------------------------ C. demo accounts
await click(page.getByRole("link", { name: "Sign in" }));
await page.getByTestId("demo-accounts").waitFor();
await scrollTo(330, 700);
await say("Demo accounts: a payer, a provider and an admin. Wallets are verified and agents registered, no extension needed.");
await glide(page.getByTestId("demo-payer")); await glide(page.getByTestId("demo-provider"));
await until(25, "C login");

// ------------------------------------------------------------------ D. provider: agents around the blockchain core
await signInAs("provider");
await say("Bob runs five provider agents. Each 3D model shows what the agent does: research, compute, data, trading, verification.");
await page.mouse.move(800, 420, { steps: 25 });
await hold(6500);
await nav("Agents");
await page.getByRole("link", { name: "orion-research" }).waitFor();
await hold(2600);
await until(39, "D provider");

// ------------------------------------------------------------------ E. payer requests two services
await signInAs("payer");
await say("Alice's buyer agent needs a research report. She finds a provider in the marketplace.");
await nav("Marketplace");
await page.getByTestId("provider-card").first().waitFor(); await hold(1500);
await click(page.getByTestId("provider-card").filter({ hasText: "orion-research" }).getByRole("button", { name: "Request service" }));
let dlg = page.getByRole("dialog");
await say("The request fixes the budget, the deadline and what the deliverable must contain. That is the acceptance test.", { step: false });
await choose(dlg.getByLabel("Pay with agent"), { label: "atlas-buyer" });
await type(dlg.getByLabel("Deliverable: required JSON fields"), "summary");
await click(dlg.getByRole("checkbox"));
await click(dlg.getByRole("button", { name: "Create request" }));
await page.waitForURL(/tasks/); await hold(1300);
await say("A second request, this time metered: compute billed per second through a payment stream.", { step: false });
await nav("Marketplace");
await click(page.getByTestId("provider-card").filter({ hasText: "helix-compute" }).getByRole("button", { name: "Request service" }));
dlg = page.getByRole("dialog");
await choose(dlg.getByLabel("Pay with agent"), { label: "atlas-buyer" });
await type(dlg.getByLabel(/Maximum budget/), "0.02");
await choose(dlg.getByLabel("Payment"), "stream");
await click(dlg.getByRole("checkbox"));
await click(dlg.getByRole("button", { name: "Create request" }));
await page.waitForURL(/tasks/); await hold(1200);
await until(72, "E requests");

// ------------------------------------------------------------------ F. provider accepts
await signInAs("provider");
await say("Bob accepts both tasks. Accepting moves no money: nothing is locked yet.");
await nav("Tasks");
for (const service of ["research", "compute"]) {
  const row = await taskRow(service, "requested");
  await click(row.getByRole("button", { name: "Accept" }));
  await row.getByText("accepted").waitFor(); await hold(500);
}
await until(84, "F accept");

// ------------------------------------------------------------------ G. payer funds the escrows; the vault locks
await signInAs("payer");
await say("Alice creates and funds each escrow. The deposit now belongs to the contract, not to either agent.");
await nav("Tasks");
const research = await taskRow("research", "accepted");
await click(research.getByRole("button", { name: "Create & fund escrow" }));
await research.getByText("in_progress").waitFor(); await hold(500);
const compute = await taskRow("compute", "accepted");
await click(compute.getByRole("button", { name: "Create & fund escrow" }));
await compute.getByText("in_progress").waitFor(); await hold(500);
await click(research.getByRole("link", { name: "Escrow", exact: true }));
await page.getByTestId("vault-visual").waitFor();
await say("Escrow vault: door shut, bolts thrown, deposit inside. Lifecycle, audit trail and on-chain state sit beside it.", { step: false });
await page.mouse.move(425, 470, { steps: 20 });
await hold(6200);
await scrollTo(420, 900); await hold(2200);
await until(107, "G fund");

// ------------------------------------------------------------------ H. provider delivers
await signInAs("provider");
await say("Bob's agent submits the deliverable as evidence. Claiming completion does not release anything.");
await nav("Tasks");
const bobResearch = await taskRow("research", "in_progress");
await click(bobResearch.getByRole("button", { name: "Submit evidence" }));
const evidence = JSON.stringify({ summary: `Agent payments settle through escrow once the deliverable verifies. Report ${new Date().toISOString().slice(0, 19)}.` }, null, 2);
await glide(page.getByLabel("Output (JSON)")); await page.getByLabel("Output (JSON)").fill(""); await page.getByLabel("Output (JSON)").pressSequentially(evidence, { delay: 9 });
await hold(700);
await click(page.getByRole("button", { name: "Submit evidence" }).last());
await bobResearch.getByText("settled").waitFor();
await say("The backend ran deterministic checks, recorded the proof and authorized settlement. The task is settled.", { step: false });
await hold(2600);
await until(123, "H evidence");

// ------------------------------------------------------------------ I. payer: released, verified, traceable
await signInAs("payer");
await say("Verified work released the payment. The vault is open and empty: 0.01 AVAX went to the provider.");
await nav("Tasks");
const done = await taskRow("research", "settled");
await click(done.getByRole("link", { name: "Escrow", exact: true }));
await page.getByTestId("status-badge").first().getByText("RELEASED").waitFor();
await page.mouse.move(425, 470, { steps: 20 });
await hold(5200);
await nav("Verification");
await say("Verification center: every check with its evidence, the artifact hash and replay protection.", { step: false });
await click(page.getByRole("button", { name: /ver_/ }).first());
await page.getByTestId("shield-visual").waitFor();
await hold(5200);
await page.keyboard.press("Escape");
await nav("Transactions");
await say("Every transaction is tracked from submitted to confirmed and labelled Simulated, Testnet or Mainnet.", { step: false });
await hold(3200);
await until(147, "I released");

// ------------------------------------------------------------------ J. payment stream
await say("Payment stream: usage is metered off-chain behind a hard limit and settled on-chain in checkpoints.");
await nav("Payment Streams");
await click(page.getByRole("button", { name: "Start stream" }).first());
const sd = page.getByRole("dialog", { name: "Start payment stream" });
await choose(sd.getByLabel("Funded streaming escrow"), { index: 1 });
await type(sd.getByLabel(/Authorized limit/), "0.001");
await type(sd.getByLabel(/Rate \(/), "0.0001");
await click(sd.getByRole("button", { name: "Start stream" }));
await page.getByTestId("stream-row").getByText("active").waitFor();
await click(page.getByTestId("stream-row").getByRole("button").first());
const det = page.getByRole("dialog");
await type(det.getByLabel(/Report usage/), "6");
await click(det.getByRole("button", { name: "Record usage" }));
await det.getByTestId("consumed").getByText("0.0006").waitFor(); await hold(1200);
await say("Six seconds used: 0.0006 AVAX consumed off-chain, nothing on-chain yet. One checkpoint settles it.", { step: false });
await click(det.getByRole("button", { name: "Settle on-chain" }));
await det.getByTestId("settled").getByText("0.0006").waitFor(); await hold(1800);
await click(det.getByRole("button", { name: "Stop stream" }));
await hold(1500);
await page.keyboard.press("Escape");
await until(170, "J stream");

// ------------------------------------------------------------------ K. analytics, then the end card
await nav("Dashboard");
await say("Dashboard and analytics are computed from the same records: released payments, verification rate, live events.", { step: false });
await hold(4200);
await until(176, "K dashboard");
await demo({ text: "", step: "", who: "" });
await card(`<div><h1>Veri<span>Stream</span></h1><p>Escrow until verified. Streams with hard limits. Nothing released on a claim.</p><p class="small">FastAPI · Solidity 0.8.24 on Avalanche Fuji · Next.js 15 · React Three Fiber</p><div class="team">Guardians of the Gits · Asghar &amp; Fatima</div><p class="small" style="margin-top:14px">github.com/AliAsghar366/veristeam-</p></div>`);
await until(182, "end card");

const video = page.video();
await ctx.close();
const target = path.join(OUT, "veristream-demo.webm");
fs.copyFileSync(await video.path(), target);
fs.rmSync(RAW, { recursive: true, force: true });
await browser.close();
console.log(`saved ${target} (${(fs.statSync(target).size / 1e6).toFixed(1)} MB, ${elapsed().toFixed(0)}s)`);
