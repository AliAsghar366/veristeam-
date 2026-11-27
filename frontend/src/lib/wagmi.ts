import { createConfig, http, injected } from "wagmi";
import { baseSepolia } from "wagmi/chains";

/** Wallet connection is separate from app authentication: connecting never creates a trusted session. */
export const wagmiConfig = createConfig({
  chains: [baseSepolia],
  connectors: [injected()],
  transports: { [baseSepolia.id]: http() },
  ssr: true,
});
