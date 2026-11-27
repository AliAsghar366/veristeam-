/** Typed service layer: UI components never contain financial logic, they call these. */
import { api, idem } from "@/lib/api";
import type {
  AppNotification, AuditEntry, LedgerEntry, Webhook, WebhookDelivery,
  Agent, Dispute, Escrow, EscrowAction, Meta, Overview, Page, Stream, Task, Token, Tx, User, Verification, Wallet, WalletChallenge,
} from "@/types/api";

export const authService = {
  register: (email: string, password: string) => api<Token>("/auth/register", { method: "POST", body: { email, password }, auth: false }),
  login: (email: string, password: string) => api<Token>("/auth/login", { method: "POST", body: { email, password }, auth: false }),
  me: () => api<User>("/auth/me"),
  wallets: () => api<Wallet[]>("/auth/wallets"),
  challenge: (address: string) => api<WalletChallenge>("/auth/wallet/challenge", { method: "POST", body: { address } }),
  verifyWallet: (address: string, signature: string, challenge_id: string) =>
    api<Wallet>("/auth/wallet/verify", { method: "POST", body: { address, signature, challenge_id } }),
};

export interface AgentInput {
  name: string; description: string; category: string; endpoint?: string; wallet_address: string;
  pricing_model: { type: "fixed" | "time" | "resource"; fixed_price?: string; rate?: string; unit?: string };
  spending_permissions: { max_per_task?: string };
}

export const agentService = {
  list: (q: { mine?: boolean; category?: string; limit?: number } = {}) => api<Page<Agent>>("/agents", { query: { limit: 100, ...q } }),
  get: (id: string) => api<Agent>(`/agents/${id}`),
  register: (b: AgentInput) => api<Agent>("/agents", { method: "POST", body: b, idempotencyKey: idem() }),
  update: (id: string, b: Partial<Pick<Agent, "name" | "description" | "category" | "endpoint">> & { status?: "active" | "inactive"; pricing_model?: AgentInput["pricing_model"]; spending_permissions?: AgentInput["spending_permissions"] }) =>
    api<Agent>(`/agents/${id}`, { method: "PATCH", body: b }),
  rotateKey: (id: string) => api<Agent>(`/agents/${id}/rotate-key`, { method: "POST" }),
  services: (q: { category?: string; q?: string; max_price?: string } = {}) => api<Page<Agent>>("/services", { query: { limit: 100, ...q } }),
};

export interface TaskInput {
  payer_agent_id: string; provider_agent_id: string; service_type: string; maximum_budget: string; deadline: string;
  verification_required: boolean; payment_mode: "fixed" | "stream"; verification_spec: Record<string, unknown>; input: Record<string, unknown>;
}

export const taskService = {
  list: (q: { status?: string; role?: string } = {}) => api<Page<Task>>("/tasks", { query: { limit: 100, ...q } }),
  get: (id: string) => api<Task>(`/tasks/${id}`),
  create: (b: TaskInput) => api<Task>("/tasks", { method: "POST", body: { ...b, currency: "ETH" }, idempotencyKey: idem() }),
  accept: (id: string) => api<Task>(`/tasks/${id}/accept`, { method: "POST" }),
  complete: (id: string, b: { execution_id: string; output: unknown }) =>
    api<{ task: Task; verification: Verification | null }>(`/tasks/${id}/complete`, { method: "POST", body: b }),
};

export const escrowService = {
  list: (q: { status?: string } = {}) => api<Page<Escrow>>("/escrows", { query: { limit: 100, ...q } }),
  get: (id: string) => api<Escrow>(`/escrows/${id}`),
  create: (task_id: string, deposit_amount?: string) => api<Escrow>("/escrows", { method: "POST", body: { task_id, deposit_amount }, idempotencyKey: idem() }),
  fund: (id: string, tx_hash?: string) => api<EscrowAction>(`/escrows/${id}/fund`, { method: "POST", body: tx_hash ? { tx_hash } : {} }),
  release: (id: string) => api<EscrowAction>(`/escrows/${id}/release`, { method: "POST" }),
  refund: (id: string) => api<EscrowAction>(`/escrows/${id}/refund`, { method: "POST" }),
  cancel: (id: string) => api<EscrowAction>(`/escrows/${id}/cancel`, { method: "POST" }),
  dispute: (id: string, reason: string) => api<Dispute>(`/escrows/${id}/dispute`, { method: "POST", body: { reason } }),
  resolve: (id: string, provider_amount: string, note?: string) => api<Dispute>(`/escrows/${id}/dispute/resolve`, { method: "POST", body: { provider_amount, note } }),
  disputes: () => api<Page<Dispute>>("/disputes"),
};

export const streamService = {
  list: () => api<Page<Stream>>("/streams", { query: { limit: 100 } }),
  get: (id: string) => api<Stream>(`/streams/${id}`),
  create: (b: { escrow_id: string; authorized_limit: string; rate: string; unit: string; duration_seconds?: number }) => api<Stream>("/streams", { method: "POST", body: b, idempotencyKey: idem() }),
  usage: (id: string, quantity: string) => api<{ stream: Stream; amount: string; duplicate: boolean }>(`/streams/${id}/usage`, { method: "POST", body: { event_id: idem(), quantity } }),
  settle: (id: string) => api<{ stream: Stream; transaction: Tx | null }>(`/streams/${id}/settle`, { method: "POST" }),
  stop: (id: string) => api<{ stream: Stream; transaction: Tx | null }>(`/streams/${id}/stop`, { method: "POST" }),
  pause: (id: string) => api<Stream>(`/streams/${id}/pause`, { method: "POST" }),
  resume: (id: string) => api<Stream>(`/streams/${id}/resume`, { method: "POST" }),
  ledger: (id: string) => api<Page<LedgerEntry>>(`/streams/${id}/ledger`, { query: { limit: 100 } }),
};

export const txService = { list: (escrow_id?: string) => api<Page<Tx>>("/transactions", { query: { limit: 100, escrow_id } }) };
export const verificationService = {
  get: (id: string) => api<Verification>(`/verifications/${id}`),
  create: (task_id: string) => api<Verification>("/verifications", { method: "POST", body: { task_id } }),
};
export const analyticsService = { overview: () => api<Overview>("/analytics/overview") };
export const metaService = { get: () => api<Meta>("/meta", { auth: false }) };

export const accountService = {
  notifications: () => api<{ items: AppNotification[]; unread: number }>("/notifications", { query: { limit: 30 } }),
  markRead: (ids?: string[]) => api<{ updated: number }>("/notifications/read", { method: "POST", body: { ids } }),
  audit: (resource_type?: string, resource_id?: string) => api<{ items: AuditEntry[] }>("/audit-logs", { query: { resource_type, resource_id, limit: 50 } }),
  changePassword: (current_password: string, new_password: string) => api<null>("/auth/password", { method: "POST", body: { current_password, new_password } }),
  setMuted: (muted_notifications: string[]) => api<User>("/auth/me", { method: "PATCH", body: { muted_notifications } }),
  webhooks: () => api<Webhook[]>("/webhooks"),
  createWebhook: (url: string, events: string[]) => api<Webhook>("/webhooks", { method: "POST", body: { url, events } }),
  deleteWebhook: (id: string) => api<null>(`/webhooks/${id}`, { method: "DELETE" }),
  deliveries: (id: string) => api<WebhookDelivery[]>(`/webhooks/${id}/deliveries`),
  testWebhook: (id: string) => api<{ queued: boolean }>(`/webhooks/${id}/test`, { method: "POST" }),
};
