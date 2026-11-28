# Frontend technical documentation

Next.js 15 (App Router) + React 19 + TypeScript, Tailwind, wagmi/viem, TanStack Query, React Hook Form + Zod, Recharts, React Three Fiber + Drei, Framer Motion, lucide-react. UI primitives are hand-written shadcn-style components in `src/components/ui` (Radix was not needed).

* **Design system:** glassmorphism tokens and classes in `src/styles/globals.css` (`.glass`, `.glass-strong`, `.glass-input`, `.btn-primary`), palette from the spec, Inter / Sora / JetBrains Mono.
* **Data:** `src/services` (typed API client calls), `src/hooks/queries.ts`, `useAction` (mutation + toast + cache refresh). No financial logic in components.
* **Realtime:** `useRealtime` opens an authenticated WebSocket with backoff reconnect and invalidates the relevant queries; persisted notifications are served by `/notifications`.
* **Wallet:** `useWallet`, `useVerifyWallet`, `useFundEscrow`. Funding in real-chain mode signs the backend's unsigned `transaction_request` with the user's wallet.
* **3D:** `components/3d` (settlement core hero with docked agent modules, status vault and shield). Lazy-loaded, visibility-gated, adaptive quality, static fallbacks, `Reduce 3D visuals` preference, `prefers-reduced-motion` and `prefers-reduced-transparency` respected. Assets: `public/models`, `public/textures`, `public/images` (see `public/ATTRIBUTION.md`).
* **Network honesty:** `NetBadge` labels simulated / testnet / mainnet everywhere transactions appear.
* **Tests:** `tests/` (vitest), `e2e/` (Playwright + axe).
