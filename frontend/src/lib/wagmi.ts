import { createConfig, http, injected } from "wagmi";
import { appChain } from "@/lib/chain";

/** Wallet connection is separate from app authentication: connecting never creates a trusted session.
 *  `injected()` covers Core Wallet and any other EIP-1193 browser wallet. */
export const wagmiConfig = createConfig({
  chains: [appChain],
  connectors: [injected()],
  transports: { [appChain.id]: http() },
  ssr: true,
});
