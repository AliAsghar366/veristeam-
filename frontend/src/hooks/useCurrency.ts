"use client";
import { useMeta } from "@/hooks/queries";
import { NATIVE_SYMBOL } from "@/lib/chain";

/** The chain's native currency symbol (AVAX on Avalanche), from the backend, falling back to the build-time config. */
export function useCurrency() {
  const meta = useMeta();
  return { native: meta.data?.native_currency.symbol ?? NATIVE_SYMBOL, tokens: meta.data?.tokens ?? [] };
}
