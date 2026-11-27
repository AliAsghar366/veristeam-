"use client";
import { CheckCircle2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { agentSchema, type AgentForm } from "@/schemas/forms";
import { agentService } from "@/services";
import { useWallet, useVerifyWallet } from "@/hooks/useWallet";
import { useWallets } from "@/hooks/queries";
import { useAction } from "@/hooks/useAction";
import { Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { useCurrency } from "@/hooks/useCurrency";
import { toast } from "@/stores/toasts";
import type { Agent } from "@/types/api";
import { useState } from "react";

export function RegisterAgent({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (a: Agent) => void }) {
  const { native } = useCurrency();
  const w = useWallet();
  const wallets = useWallets();
  const verify = useVerifyWallet();
  const [verifying, setVerifying] = useState(false);
  const { register, handleSubmit, formState: { errors }, reset } = useForm<AgentForm>({ resolver: zodResolver(agentSchema), defaultValues: { pricingType: "fixed" } });
  const verified = !!w.address && !!wallets.data?.some((x) => x.address.toLowerCase() === w.address!.toLowerCase() && x.verified_at);

  const create = useAction((v: AgentForm) => agentService.register({
    name: v.name, description: v.description ?? "", category: v.category.toLowerCase(), endpoint: v.endpoint || undefined, wallet_address: w.address!,
    pricing_model: v.pricingType === "fixed" ? { type: "fixed", fixed_price: v.price } : { type: "time", rate: v.price, unit: "second" },
    spending_permissions: v.maxPerTask ? { max_per_task: v.maxPerTask } : {},
  }), { success: "Agent registered", onSuccess: (a) => { reset(); onCreated(a); } });

  return (
    <Modal open={open} onClose={onClose} title="Register agent">
      {!w.isConnected ? (
        <div className="grid gap-3"><p className="text-sm text-muted">Connect the wallet this agent will use. Connecting does not sign you in or authorize anything.</p>
          <Button onClick={() => w.connect().catch((e) => toast({ tone: "error", title: "Wallet connection failed", detail: String(e?.message ?? e) }))}>{w.hasProvider ? "Connect wallet" : "No wallet detected"}</Button></div>
      ) : !verified ? (
        <div className="grid gap-3"><p className="text-sm text-muted">Prove you own <span className="font-mono text-xs">{w.address}</span> by signing a message. This is free and authorizes no transaction.</p>
          <Button loading={verifying} onClick={async () => { setVerifying(true); try { await verify(); toast({ tone: "success", title: "Wallet verified" }); } catch (e) { toast({ tone: "error", title: "Verification failed", detail: e instanceof Error ? e.message : String(e) }); } finally { setVerifying(false); } }}>Sign &amp; verify wallet</Button></div>
      ) : (
        <form onSubmit={handleSubmit((v) => create.mutate(v))} className="grid gap-4" noValidate>
          <p className="flex items-center gap-2 font-mono text-xs text-success"><CheckCircle2 className="h-4 w-4" aria-hidden />wallet {w.address} verified</p>
          <Field id="name" label="Name" error={errors.name?.message}><Input id="name" {...register("name")} /></Field>
          <Field id="category" label="Service category" error={errors.category?.message} hint="e.g. research, data, compute"><Input id="category" {...register("category")} /></Field>
          <Field id="description" label="Description" error={errors.description?.message}><Textarea id="description" rows={2} {...register("description")} /></Field>
          <Field id="endpoint" label="Endpoint (optional)" error={errors.endpoint?.message}><Input id="endpoint" placeholder="https://" {...register("endpoint")} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="pricingType" label="Pricing"><Select id="pricingType" {...register("pricingType")}><option value="fixed">Fixed price</option><option value="time">Per second</option></Select></Field>
            <Field id="price" label={`Price (${native})`} error={errors.price?.message}><Input id="price" inputMode="decimal" placeholder="0.01" {...register("price")} /></Field>
          </div>
          <Field id="maxPerTask" label={`Spending limit per task (${native}, optional)`} error={errors.maxPerTask?.message}><Input id="maxPerTask" inputMode="decimal" {...register("maxPerTask")} /></Field>
          <Button type="submit" loading={create.isPending}>Register agent</Button>
        </form>
      )}
    </Modal>
  );
}
