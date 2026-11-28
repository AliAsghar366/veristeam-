import { defineConfig, devices } from "@playwright/test";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const REPO = path.resolve(__dirname, "..");
const WIN = process.platform === "win32";
// Python for the backend: VS_PYTHON, else the repo's .venv, else the system interpreter. Quoted: the path may contain spaces.
const VENV = path.join(REPO, ".venv", WIN ? "Scripts/python.exe" : "bin/python");
const PY = `"${process.env.VS_PYTHON ?? (fs.existsSync(VENV) ? VENV : WIN ? "python" : "python3")}"`;
const DB = path.join(os.tmpdir(), `veristream-e2e-${process.pid}.db`).split(path.sep).join("/");
// CHROMIUM_PATH overrides the browser; otherwise Playwright's own Chromium is used (`npx playwright install chromium`).
const CHROMIUM = process.env.CHROMIUM_PATH ?? (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    launchOptions: { ...(CHROMIUM ? { executablePath: CHROMIUM } : {}), args: ["--no-sandbox"] },
    ...devices["Desktop Chrome"],
  },
  webServer: [
    {
      // Real backend: FastAPI + SQLite + the simulated chain, same code paths as production.
      command: `${PY} -m alembic upgrade head && ${PY} -m uvicorn app.main:app --port 8000`,
      cwd: REPO,
      url: "http://localhost:8000/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        DATABASE_URL: `sqlite:///${DB}`, JWT_SECRET: "e2e-secret-e2e-secret-e2e-secret-123456", CHAIN_MODE: "mock", APP_ENV: "test",
        RATE_LIMIT_ENABLED: "false", CORS_ORIGINS: '["http://localhost:3000"]', CHAIN_CONFIRMATIONS: "1", CHAIN_AUTO_SYNC: "true",
        DEMO_ACCOUNTS: "true", RUN_EVENT_LISTENER: "false",
      },
    },
    { command: "npx next start -p 3000", url: "http://localhost:3000", reuseExistingServer: false, timeout: 60_000 },
  ],
});
