"use client";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { agentSchema, type AgentForm } from "@/schemas/forms";
import { agentService } from "@/services";
import { useAction } from "@/hooks/useAction";
import { Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { useCurrency } from "@/hooks/useCurrency";
import type { Agent } from "@/types/api";

export function EditAgent({ agent, open, onClose }: { agent: Agent; open: boolean; onClose: () => void }) {
  const { native } = useCurrency();
  const pm = agent.pricing_model;
  const { register, handleSubmit, formState: { errors } } = useForm<AgentForm>({
    resolver: zodResolver(agentSchema),
    defaultValues: { name: agent.name, category: agent.category, description: agent.description, endpoint: agent.endpoint ?? "", pricingType: pm.type === "time" ? "time" : "fixed", price: (pm.type === "time" ? pm.rate : pm.fixed_price) ?? "", maxPerTask: agent.spending_permissions?.max_per_task ?? "" },
  });
  const save = useAction((v: AgentForm) => agentService.update(agent.id, {
    name: v.name, description: v.description ?? "", category: v.category.toLowerCase(), endpoint: v.endpoint || (null as unknown as string),
    pricing_model: v.pricingType === "fixed" ? { type: "fixed", fixed_price: v.price } : { type: "time", rate: v.price, unit: "second" },
    spending_permissions: v.maxPerTask ? { max_per_task: v.maxPerTask } : {},
  }), { success: "Agent updated", onSuccess: onClose });
  return (
    <Modal open={open} onClose={onClose} title="Edit agent">
      <p className="mb-3 text-xs text-muted">The wallet address cannot be changed: register a new agent for a different wallet.</p>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4" noValidate>
        <Field id="e-name" label="Name" error={errors.name?.message}><Input id="e-name" {...register("name")} /></Field>
        <Field id="e-category" label="Service category" error={errors.category?.message}><Input id="e-category" {...register("category")} /></Field>
        <Field id="e-description" label="Description" error={errors.description?.message}><Textarea id="e-description" rows={2} {...register("description")} /></Field>
        <Field id="e-endpoint" label="Endpoint (optional)" error={errors.endpoint?.message}><Input id="e-endpoint" {...register("endpoint")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="e-pricing" label="Pricing"><Select id="e-pricing" {...register("pricingType")}><option value="fixed">Fixed price</option><option value="time">Per second</option></Select></Field>
          <Field id="e-price" label={`Price (${native})`} error={errors.price?.message}><Input id="e-price" inputMode="decimal" {...register("price")} /></Field>
        </div>
        <Field id="e-max" label={`Spending limit per task (${native}, optional)`} error={errors.maxPerTask?.message}><Input id="e-max" inputMode="decimal" {...register("maxPerTask")} /></Field>
        <Button type="submit" loading={save.isPending}>Save changes</Button>
      </form>
    </Modal>
  );
}
