/** API shapes (VS-BE-001 / docs/INTEGRATION.md). Money is a decimal string; *_base_units are exact integer strings. */
export type AgentStatus = "pending" | "active" | "suspended" | "inactive";
export type TaskStatus = "cancelled" | "requested" | "accepted" | "in_progress" | "submitted" | "verified" | "settled" | "rejected" | "disputed" | "refunded" | "resolved" | "expired";
export type EscrowStatus = "CREATED" | "FUNDED" | "TASK_IN_PROGRESS" | "AWAITING_VERIFICATION" | "VERIFIED" | "SETTLEMENT_AUTHORIZED" | "RELEASED" | "REJECTED" | "DISPUTED" | "RESOLUTION" | "REFUNDED" | "CANCELLED";
export type StreamStatus = "active" | "paused" | "limit_reached" | "stopped";
export type VerificationStatus = "pending" | "verified" | "rejected" | "expired" | "disputed";
export type TxStatus = "submitted" | "pending" | "confirmed" | "failed";

export interface Page<T> { items: T[]; total: number; limit: number; offset: number }
export interface User { id: string; email: string; role: "developer" | "admin"; created_at: string; muted_notifications?: string[] }
export interface Token { access_token: string; expires_in: number; user: User }
export interface Wallet { id: string; address: string; chain_id: number; verified_at: string | null }
export interface WalletChallenge { challenge_id: string; address: string; chain_id: number; nonce: string; message: string; expires_at: string }

export interface PricingModel { type: "fixed" | "time" | "resource"; currency?: string; fixed_price?: string; rate?: string; unit?: string; unit_prices?: Record<string, string> }
export interface Agent {
  id: string; name: string; description: string; category: string; endpoint: string | null; wallet_address: string;
  pricing_model: PricingModel; status: AgentStatus; created_at: string;
  owner_id?: string; spending_permissions?: { max_per_task?: string; allowed_categories?: string[]; blocked_agents?: string[] };
  api_key_prefix?: string | null; updated_at?: string; api_key?: string | null;
}
export interface Task {
  id: string; request_id: string | null; payer_agent_id: string; provider_agent_id: string; service_type: string;
  maximum_budget: string; maximum_budget_base_units: string; currency: string; status: TaskStatus; payment_mode: "fixed" | "stream";
  verification_required: boolean; deadline: string; execution_id: string | null; input: Record<string, unknown>;
  result: Record<string, unknown> | null; escrow_id: string | null; verification_id: string | null;
  created_at: string; accepted_at: string | null; completed_at: string | null;
}
export interface Escrow {
  id: string; task_id: string; contract_address: string; chain_id: number; onchain_id: string; payer_wallet: string; provider_wallet: string;
  currency: string; token_address: string | null; deposit_amount: string; deposit_amount_base_units: string; released_amount: string; refunded_amount: string;
  payment_mode: "fixed" | "stream"; status: EscrowStatus; deadline: string; created_at: string; updated_at: string;
}
export interface TransactionRequest { to: string; data: string; value: string; chain_id: number }
export interface Tx {
  id: string; escrow_id: string | null; resource_type: string | null; resource_id: string | null; transaction_hash: string | null;
  chain_id: number; transaction_type: string; amount: string | null; status: TxStatus; error: string | null; block_number: number | null; created_at: string;
  sender: string | null; receiver: string | null; token: string;
}
export interface EscrowAction { escrow: Escrow; transaction: Tx | null; transaction_request: TransactionRequest | null; approval_request: TransactionRequest | null }
export interface Stream {
  id: string; escrow_id: string; payer_agent_id: string; provider_agent_id: string; currency: string; unit: string; rate: string;
  unit_prices: Record<string, string>; authorized_limit: string; consumed_amount: string; settled_amount: string; remaining_amount: string;
  unsettled_amount: string; settlement_nonce: number; status: StreamStatus; version: number; started_at: string; stopped_at: string | null; expires_at: string | null;
}
export interface Verification {
  id: string; task_id: string; execution_id: string; method: string; status: VerificationStatus; artifact_hash: string | null;
  evidence_reference: string | null; result: { passed?: boolean; checks?: { name: string; passed: boolean; detail: string }[] };
  created_at: string; verified_at: string | null;
}
export interface Dispute { id: string; task_id: string; escrow_id: string; opened_by: string; reason: string; status: string; resolution: Record<string, unknown> | null; created_at: string; resolved_at: string | null }
export interface Overview {
  currency: string; generated_at: string;
  agents: { total: number; active: number }; tasks: { total: number; by_status: Record<string, number> };
  escrows: { total: number; by_status: Record<string, number>; locked: string; released: string; refunded: string };
  streams: { total: number; active: number; consumed: string; settled: string };
  verifications: { total: number; verified: number; rejected: number; success_rate: number | null };
}
export interface DeploymentRecord {
  chain_id: number; deployer: string; operator: string; arbiter: string; deployed_at: number;
  contracts: Record<string, { address: string; deployment_tx: string; block: number; explorer: string; deployment_tx_explorer: string }>;
}
export interface Meta {
  chain_mode: "mock" | "web3"; chain_id: number; chain_id_hex: string; chain_name: string; is_testnet: boolean; rpc_url: string;
  explorer_url: string; explorer_tx_url: string; explorer_address_url: string; currency: string;
  native_currency: { symbol: string; decimals: number }; tokens: { symbol: string; address: string; decimals: number }[];
  faucets: { native: string; usdc: string; note: string }; contracts: Record<string, string>; contracts_configured: boolean; deployment: DeploymentRecord | null;
  /** Demo sign-ins for testers. Empty unless the backend runs with DEMO_ACCOUNTS=true on the simulated chain. */
  demo_accounts?: DemoAccount[];
}
export interface DemoAccount { persona: "payer" | "provider" | "admin"; name: string; email: string; password: string; role: string; summary: string }
export interface RealtimeEvent { event_id: string; type: string; resource_id: string; timestamp: string; status: string | null; sequence: number; data: Record<string, unknown> }

export interface LedgerEntry { id: string; stream_id: string; event_type: "usage" | "settlement" | "adjustment"; amount: string; quantity: string | null; resource: string | null; idempotency_key: string; meta: Record<string, unknown>; created_at: string }
export interface AppNotification { id: string; type: string; title: string; resource_id: string; status: string | null; data: Record<string, unknown>; read: boolean; created_at: string }
export interface AuditEntry { id: string; actor_id: string | null; action: string; resource_type: string; resource_id: string | null; meta: Record<string, unknown>; created_at: string }
export interface Webhook { id: string; url: string; events: string[]; active: boolean; created_at: string; secret?: string | null }
export interface WebhookDelivery { id: string; event_id: string; event_type: string; status_code: number | null; attempts: number; success: boolean; error: string | null; created_at: string }
