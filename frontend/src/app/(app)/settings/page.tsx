"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, Input, Mono, PageHeader, QueryBoundary, StatusBadge } from "@/components/ui";
import { NetBadge } from "@/components/ui/extra";
import { useMeta, useWallets } from "@/hooks/queries";
import { useVerifyWallet, useWallet } from "@/hooks/useWallet";
import { useAction } from "@/hooks/useAction";
import { accountService, authService } from "@/services";
import { useSession } from "@/stores/session";
import { usePrefs, setPrefs } from "@/stores/prefs";
import { toast } from "@/stores/toasts";
import { useQuery, useQueryClient } from "@tanstack/react-query";

const NOTIFY = [["escrow.released", "Escrow released"], ["escrow.refunded", "Escrow refunded"], ["escrow.created", "Escrow created"], ["verification.completed", "Verification completed"], ["stream.started", "Stream started"], ["stream.stopped", "Stream stopped"], ["agent.status_changed", "Agent status changed"], ["transaction.failed", "Transaction failed"]] as const;

export default function SettingsPage() {
  const { user, signOut } = useSession();
  const router = useRouter();
  const qc = useQueryClient();
  const w = useWallet();
  const wallets = useWallets();
  const meta = useMeta();
  const verify = useVerifyWallet();
  const prefs = usePrefs();
  const me = useQuery({ queryKey: ["me"], queryFn: authService.me });
  const [busy, setBusy] = useState(false);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const pw = useAction(() => accountService.changePassword(cur, next), { success: "Password changed", onSuccess: () => { setCur(""); setNext(""); } });
  const [muted, setMuted] = useState<string[]>([]);
  useEffect(() => { if (me.data) setMuted(me.data.muted_notifications ?? []); }, [me.data]);
  const save = useAction((next: string[]) => accountService.setMuted(next), { onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }), onError: () => setMuted(me.data?.muted_notifications ?? []) } as never);
  const toggle = (type: string) => { const next = muted.includes(type) ? muted.filter((m) => m !== type) : [...muted, type]; setMuted(next); save.mutate(next); }; // optimistic

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card><h2 className="mb-3 font-display font-semibold">Profile</h2>
          <dl className="grid grid-cols-[90px_1fr] gap-3 text-sm"><dt className="text-muted">Email</dt><dd>{user?.email}</dd><dt className="text-muted">Role</dt><dd>{user?.role}</dd><dt className="text-muted">User ID</dt><dd><Mono>{user?.id}</Mono></dd></dl></Card>

        <Card><h2 className="mb-3 font-display font-semibold">Connected wallets</h2>
          <p className="mb-3 text-xs text-muted">Connecting a wallet does not authenticate you. Verify ownership with a signature to use it for agents.</p>
          <QueryBoundary q={wallets} isEmpty={(d) => d.length === 0} empty={<p className="mb-3 text-sm text-muted">No verified wallets yet.</p>}>
            {(d) => <ul className="mb-3 grid gap-2">{d.map((x) => <li key={x.id} className="glass-input flex items-center justify-between gap-2 rounded-xl px-3 py-2"><Mono>{x.address}</Mono><StatusBadge status={x.verified_at ? "verified" : "pending"} /></li>)}</ul>}
          </QueryBoundary>
          {w.isConnected ? <Button loading={busy} onClick={async () => { setBusy(true); try { await verify(); toast({ tone: "success", title: "Wallet verified" }); } catch (e) { toast({ tone: "error", title: "Verification failed", detail: e instanceof Error ? e.message : String(e) }); } finally { setBusy(false); } }}>Verify connected wallet</Button>
            : <Button variant="secondary" onClick={() => w.connect().catch(() => toast({ tone: "error", title: "No wallet available" }))}>Connect wallet</Button>}</Card>

        <Card><h2 className="mb-3 font-display font-semibold">Security</h2>
          <form onSubmit={(e) => { e.preventDefault(); pw.mutate(); }} className="grid gap-3">
            <Field id="cur" label="Current password"><Input id="cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field id="new" label="New password" hint="At least 10 characters"><Input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
            <Button type="submit" loading={pw.isPending} disabled={!cur || next.length < 10}>Change password</Button>
          </form>
          <p className="mt-3 text-xs text-muted">VeriStream never asks for private keys or seed phrases. Agent API credentials are managed in the Developer Console.</p>
          <Button variant="ghost" className="mt-2 px-0" onClick={() => { signOut(); router.replace("/"); }}>Sign out of this session</Button></Card>

        <Card><h2 className="mb-1 font-display font-semibold">Notifications</h2>
          <p className="mb-3 text-xs text-muted">Choose which events create in-app notifications. Real-time updates on open pages are not affected.</p>
          <fieldset className="grid gap-2" aria-label="Notification types">{NOTIFY.map(([t, label]) => (
            <label key={t} className="flex items-center justify-between gap-3 text-sm"><span>{label}</span>
              <input type="checkbox" role="switch" aria-label={label} checked={!muted.includes(t)} onChange={() => toggle(t)} className="h-4 w-4" /></label>))}</fieldset></Card>

        <Card><h2 className="mb-3 font-display font-semibold">Network</h2>
          <dl className="grid grid-cols-[110px_1fr] gap-3 text-sm"><dt className="text-muted">Active network</dt><dd>{meta.data?.chain_name} <NetBadge /></dd><dt className="text-muted">Chain ID</dt><dd className="font-mono text-xs">{meta.data?.chain_id}</dd></dl>
          <p className="mt-3 text-xs text-muted">The network is selected by the deployment, not per user. Avalanche Fuji C-Chain (testnet) is the supported network in this release; Core Wallet or any EIP-1193 wallet can connect.</p></Card>

        <Card><h2 className="mb-3 font-display font-semibold">Preferences</h2>
          <label className="flex items-center justify-between gap-3 text-sm"><span>Reduce 3D visuals<span className="block text-xs text-muted">Use static views instead of 3D scenes (saved in this browser)</span></span>
            <input type="checkbox" role="switch" aria-label="Reduce 3D visuals" checked={prefs.reduce3d} onChange={(e) => setPrefs({ reduce3d: e.target.checked })} className="h-4 w-4" /></label></Card>
      </div>
    </>
  );
}
