import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const REPO = path.resolve(__dirname, "..");
const PY = process.env.VS_PYTHON ?? "python3";

/** Real-blockchain end-to-end: backend in CHAIN_MODE=web3 (operator key signs real transactions), real contracts on a local Hardhat
 *  node (chain id 43113, Cancun), and a browser wallet that signs real transactions. Not Avalanche Fuji: see documentation/AVALANCHE_FUJI.md. */
export default defineConfig({
  testDir: "./e2e-real",
  timeout: 150_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3001", trace: "off", launchOptions: { executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox"] }, ...devices["Desktop Chrome"] },
  webServer: [
    { command: `${PY} scripts/devnode.py --port 8545 --api-port 8001 --deploy-dir /tmp/vs-real-e2e`, cwd: REPO, url: "http://localhost:8001/ready", timeout: 120_000, reuseExistingServer: false },
    { command: "NEXT_DIST_DIR=.next-real npx next start -p 3001", url: "http://localhost:3001", timeout: 60_000, reuseExistingServer: false },
  ],
});
