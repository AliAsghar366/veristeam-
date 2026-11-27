import { describe, expect, it } from "vitest";
import { agentSchema, amount, requestSchema } from "@/schemas/forms";
import { formatBase, weiToEthNumber } from "@/lib/format";
import { sameAddress, toSendParams } from "@/contracts/escrow";
import { volumeByDay } from "@/lib/volume";
import { shortHash } from "@/lib/utils";
import type { Tx } from "@/types/api";

describe("money handling", () => {
  it("accepts exact decimals and rejects floats/excess precision", () => {
    expect(amount.safeParse("0.01").success).toBe(true);
    expect(amount.safeParse("0.000000000000000001").success).toBe(true);
    for (const bad of ["0", "-1", "abc", "1e-3", "0.0000000000000000001", ""]) expect(amount.safeParse(bad).success, bad).toBe(false);
  });
  it("formats base units exactly (no float rounding)", () => {
    expect(formatBase("10000000000000000")).toBe("0.01");
    expect(formatBase("1")).toBe("0.000000000000000001");
    expect(formatBase("123456789012345678901234567890")).toBe("123456789012.34567890123456789");
    expect(weiToEthNumber("1500000000000000000")).toBe(1.5);
  });
});

describe("forms", () => {
  it("validates agent registration", () => {
    expect(agentSchema.safeParse({ name: "a", category: "x", pricingType: "fixed", price: "0.01" }).success).toBe(false);
    expect(agentSchema.safeParse({ name: "agent", category: "research", pricingType: "fixed", price: "0.01", endpoint: "" }).success).toBe(true);
  });
  it("requires explicit confirmation of terms before requesting a service", () => {
    const base = { currency: "AVAX", payer: "agent_1", budget: "0.01", hours: 24, mode: "fixed" };
    expect(requestSchema.safeParse({ ...base, confirm: false }).success).toBe(false);
    expect(requestSchema.safeParse({ ...base, confirm: true }).success).toBe(true);
  });
});

describe("contract interaction layer", () => {
  it("turns the backend's transaction request into typed wallet params", () => {
    const p = toSendParams({ to: "0xabc", data: "0x1234", value: "10000000000000000", chain_id: 43113 });
    expect(p.value).toBe(10_000_000_000_000_000n);
    expect(p.chainId).toBe(43113);
  });
  it("compares addresses case-insensitively and handles missing values", () => {
    expect(sameAddress("0xAbC", "0xabc")).toBe(true);
    expect(sameAddress(undefined, "0xabc")).toBe(false);
  });
  it("shortens hashes", () => expect(shortHash("0x" + "ab".repeat(32))).toBe("0xababab…ababab"));
});

describe("chart data", () => {
  const tx = (o: Partial<Tx>): Tx => ({ id: "t", escrow_id: null, resource_type: null, resource_id: null, transaction_hash: null, chain_id: 1, transaction_type: "escrow_release", amount: "1000000000000000000", status: "confirmed", error: null, block_number: 1, created_at: "2026-11-27T10:00:00Z", sender: null, receiver: null, token: "ETH", ...o });
  it("sums only confirmed settlement transactions per day", () => {
    const d = volumeByDay([tx({}), tx({ amount: "500000000000000000" }), tx({ status: "pending" }), tx({ transaction_type: "escrow_fund" }), tx({ created_at: "2026-11-28T10:00:00Z" })]);
    expect(d).toEqual([{ day: "11-27", eth: 1.5 }, { day: "11-28", eth: 1 }]);
  });
});
