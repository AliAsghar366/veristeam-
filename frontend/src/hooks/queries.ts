"use client";
import { useQuery } from "@tanstack/react-query";
import { agentService, analyticsService, escrowService, metaService, streamService, taskService, txService, verificationService, authService } from "@/services";

export const useOverview = () => useQuery({ queryKey: ["overview"], queryFn: analyticsService.overview });
export const useMyAgents = () => useQuery({ queryKey: ["agents", "mine"], queryFn: () => agentService.list({ mine: true }) });
export const useAgent = (id: string) => useQuery({ queryKey: ["agents", id], queryFn: () => agentService.get(id) });
export const useServices = (q: { category?: string; q?: string }) => useQuery({ queryKey: ["agents", "services", q], queryFn: () => agentService.services(q) });
export const useTasks = () => useQuery({ queryKey: ["tasks"], queryFn: () => taskService.list() });
export const useEscrows = () => useQuery({ queryKey: ["escrows"], queryFn: () => escrowService.list() });
export const useEscrow = (id: string) => useQuery({ queryKey: ["escrows", id], queryFn: () => escrowService.get(id) });
export const useStreams = () => useQuery({ queryKey: ["streams"], queryFn: streamService.list });
export const useTransactions = (escrowId?: string) => useQuery({ queryKey: ["transactions", escrowId ?? "all"], queryFn: () => txService.list(escrowId) });
export const useVerification = (id: string | null) => useQuery({ queryKey: ["verifications", id], queryFn: () => verificationService.get(id!), enabled: !!id });
export const useMeta = () => useQuery({ queryKey: ["meta"], queryFn: metaService.get, staleTime: 5 * 60_000 });
export const useWallets = () => useQuery({ queryKey: ["wallets"], queryFn: authService.wallets });
