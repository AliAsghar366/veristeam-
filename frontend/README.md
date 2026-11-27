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

`npm run e2e` expects the backend's Python environment: `VS_PYTHON=/path/to/venv/bin/python npm run e2e`.
Browser: Playwright's Chromium (`CHROMIUM_PATH` overrides the executable).

## Behaviour notes
* Wallet connection and app login are separate. Wallet ownership is proven by a signed challenge; the app never touches keys.
* With a real chain the payer's wallet signs the escrow deposit (`transaction_request` from the API); with the simulated chain the backend stands in for the wallet.
* Every dashboard figure comes from the API; empty/loading/error states are implemented everywhere.
* Transactions are shown as submitted → pending → confirmed / failed; stream pages separate **off-chain accounting** from **on-chain settlement**.
* Visual system: glassmorphism (translucent blurred surfaces, gradient hairline borders, ambient aurora backdrop, film grain) defined as tokens/classes in `src/styles/globals.css`; Inter / Sora / JetBrains Mono; lucide icons; no emoji anywhere.
* 3D: glass transmission crystal lit by a Poly Haven HDRI, a glTF robot mascot and glass agent nodes. Renders only while visible, respects
  `prefers-reduced-motion`, falls back to a static list / SVG without WebGL, and honours `prefers-reduced-transparency`.
* Third-party assets (HDRI, GLB, photos, fonts, icons) and their licenses are listed in `public/ATTRIBUTION.md`.
* Not in this release (the backend has no API for them): webhook configuration, request logs, agent reputation. The UI says so instead of faking data.
