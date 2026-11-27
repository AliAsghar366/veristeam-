import { z } from "zod";

/** Decimal string with at most 18 fractional digits (matches the backend's exact-money rule). */
export const amount = z.string().trim().regex(/^\d+(\.\d{1,18})?$/, "Enter a decimal amount, e.g. 0.01").refine((v) => Number(v) > 0, "Must be greater than zero");

export const authSchema = z.object({ email: z.string().email("Enter a valid email"), password: z.string().min(10, "At least 10 characters") });
export const agentSchema = z.object({
  name: z.string().min(2, "At least 2 characters").max(120),
  category: z.string().min(2, "Required").max(80),
  description: z.string().max(2000).optional(),
  endpoint: z.string().url("Must be a URL").optional().or(z.literal("")),
  pricingType: z.enum(["fixed", "time"]),
  price: amount,
  maxPerTask: amount.optional().or(z.literal("")),
});
export const requestSchema = z.object({
  currency: z.string().min(1),
  payer: z.string().min(1, "Choose a payer agent"),
  budget: amount,
  hours: z.coerce.number().int().min(1).max(720),
  requiredFields: z.string().optional(),
  taskInput: z.string().optional(),
  mode: z.enum(["fixed", "stream"]),
  confirm: z.literal(true, { errorMap: () => ({ message: "Please confirm the terms" }) }),
});
export const streamSchema = z.object({ escrow: z.string().min(1, "Choose an escrow"), limit: amount, rate: amount, unit: z.string().min(1), duration: z.coerce.number().int().min(0) });
export type AgentForm = z.infer<typeof agentSchema>;
