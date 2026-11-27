"use client";
import { Button, Card, Mono, PageHeader, QueryBoundary, StatusBadge } from "@/components/ui";
import { useWallets } from "@/hooks/queries";
import { useVerifyWallet, useWallet } from "@/hooks/useWallet";
import { useSession } from "@/stores/session";
import { toast } from "@/stores/toasts";
import { useState } from "react";

export default function SettingsPage() {
  const { user } = useSession();
  const w = useWallet();
  const wallets = useWallets();
  const verify = useVerifyWallet();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="panel"><h2 className="mb-3 font-semibold">Account</h2>
          <dl className="grid grid-cols-[90px_1fr] gap-3 text-sm"><dt className="text-muted">Email</dt><dd>{user?.email}</dd><dt className="text-muted">Role</dt><dd>{user?.role}</dd><dt className="text-muted">User ID</dt><dd><Mono>{user?.id}</Mono></dd></dl></Card>
        <Card className="panel"><h2 className="mb-3 font-semibold">Wallets</h2>
          <p className="mb-3 text-xs text-muted">Connecting a wallet does not authenticate you. Verify ownership with a signature to use it for agents.</p>
          <QueryBoundary q={wallets} isEmpty={(d) => d.length === 0} empty={<p className="text-sm text-muted">No verified wallets yet.</p>}>
            {(d) => <ul className="mb-3 grid gap-2">{d.map((x) => <li key={x.id} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2"><Mono>{x.address}</Mono><StatusBadge status={x.verified_at ? "verified" : "pending"} /></li>)}</ul>}
          </QueryBoundary>
          {w.isConnected ? <Button loading={busy} onClick={async () => { setBusy(true); try { await verify(); toast({ tone: "success", title: "Wallet verified" }); } catch (e) { toast({ tone: "error", title: "Verification failed", detail: e instanceof Error ? e.message : String(e) }); } finally { setBusy(false); } }}>Verify connected wallet</Button>
            : <Button variant="secondary" onClick={() => w.connect().catch(() => toast({ tone: "error", title: "No wallet available" }))}>Connect wallet</Button>}
        </Card>
      </div>
    </>
  );
}
