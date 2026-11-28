# VeriStream Frontend (VS-FE-001)

Next.js 15 · React 19 · TypeScript · Tailwind · React Three Fiber/Drei · Framer-ready · Recharts · wagmi + viem ·
TanStack Query · React Hook Form + Zod · authenticated WebSocket.

```
src/app/            landing, /login, and the authenticated app: dashboard agents marketplace tasks streams escrow transactions verification analytics developer settings
src/services/       typed API layer (all backend calls); src/contracts/ typed wallet-transaction layer — no financial logic in components
src/hooks/          queries, mutations (useAction), wallet (connect / verify / fund), realtime (WebSocket → cache invalidation + toasts)
src/components/     ui · layout · 3d (R3F scene + static fallback) · charts · agents · escrow · payments
tests/              vitest unit tests;  e2e/ Playwright against the real backend
```

## Run

```bash
cp .env.example .env.local        # NEXT_PUBLIC_API_URL → backend (CORS_ORIGINS on the backend must include this origin)
npm install && npm run dev        # http://localhost:3000
npm test                          # unit tests
npm run build && npm run e2e      # end-to-end (starts the backend with a simulated chain + `next start`)
```

`npm run e2e` uses the repo's `.venv` Python when it exists (`VS_PYTHON=/path/to/python` overrides it) and Playwright's own
Chromium (`npx playwright install chromium` once; `CHROMIUM_PATH` overrides the executable). Works on Linux, macOS and Windows.

## Behaviour notes
* Wallet connection and app login are separate. Wallet ownership is proven by a signed challenge; the app never touches keys.
* With a real chain the payer's wallet signs the escrow deposit (`transaction_request` from the API); with the simulated chain the backend stands in for the wallet.
* Every dashboard figure comes from the API; empty/loading/error states are implemented everywhere.
* Transactions are shown as submitted → pending → confirmed / failed; stream pages separate **off-chain accounting** from **on-chain settlement**.
* Visual system: glassmorphism (translucent blurred surfaces, gradient hairline borders, ambient aurora backdrop, film grain) defined as tokens/classes in `src/styles/globals.css`; Inter / Sora / JetBrains Mono; lucide icons; no emoji anywhere.
* 3D: one industrial style (brushed steel, graphite, clear glass, one accent colour), and every model mirrors backend state. The hero is the
  **settlement core** (`src/components/3d/industrial.tsx`): a turntable base, a sealed glass canister holding the chain as a stack of machined
  blocks, and two gimbal rings, with agents docked around it as hexagonal modules (plus a category model each on the dashboard). The
  **escrow vault** follows the escrow status and the **verification shield** follows the result (`models.tsx`). Geometry is procedural; the
  only assets are a Poly Haven warehouse HDRI and two ambientCG brushed-steel maps (CC0). Scenes render only while visible, respect
  `prefers-reduced-motion`, step quality down and then fall back to a static list / SVG / icon, and honour `prefers-reduced-transparency`.
* Demo accounts: when the backend runs with `DEMO_ACCOUNTS=true` on the simulated chain, `/login` lists one-click sign-ins (payer, provider, admin).
* `node scripts/screenshots.mjs` and `node scripts/demo-video.mjs` regenerate `documentation/screenshots` and `documentation/demo` from a running demo stack.
* Third-party assets (HDRI, texture maps, photos, fonts, icons) and their licenses are listed in `public/ATTRIBUTION.md`.
* Not in this release (the backend has no API for them): webhook configuration, request logs, agent reputation. The UI says so instead of faking data.
