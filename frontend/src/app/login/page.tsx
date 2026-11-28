"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { authSchema } from "@/schemas/forms";
import { authService } from "@/services";
import { useSession } from "@/stores/session";
import { Button, Card, Field, Input } from "@/components/ui";
import { Logo } from "@/components/layout/Logo";
import { useMeta } from "@/hooks/queries";
import { Gavel, ShoppingCart, Store, type LucideIcon } from "lucide-react";
import type { DemoAccount } from "@/types/api";

const PERSONA_ICON: Record<DemoAccount["persona"], LucideIcon> = { payer: ShoppingCart, provider: Store, admin: Gavel };

type F = { email: string; password: string };

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { signIn } = useSession();
  const [mode, setMode] = useState<"signin" | "signup">(params.get("mode") === "signup" ? "signup" : "signin");
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(authSchema) });
  const meta = useMeta();
  const demos = meta.data?.demo_accounts ?? [];
  const [demoBusy, setDemoBusy] = useState<string | null>(null);

  // One-click sign-in for testers. The accounts only exist when the backend runs the simulated chain with DEMO_ACCOUNTS=true.
  const demoSignIn = async (a: DemoAccount) => {
    setError(null); setDemoBusy(a.persona);
    try { signIn(await authService.login(a.email, a.password)); router.push("/dashboard"); }
    catch (e) { setError(e instanceof Error ? e.message : "Demo sign-in failed"); setDemoBusy(null); }
  };

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      const t = mode === "signup" ? await authService.register(v.email, v.password) : await authService.login(v.email, v.password);
      signIn(t);
      router.push("/dashboard");
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong"); }
  });

  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <Card className="p-8">
          <h1 className="text-xl font-bold">{mode === "signup" ? "Create developer account" : "Sign in"}</h1>
          <p className="mb-6 mt-1 text-sm text-muted">Wallet connection is separate: you will link and verify a wallet after signing in.</p>
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <Field id="email" label="Email" error={errors.email?.message}><Input id="email" type="email" autoComplete="email" {...register("email")} /></Field>
            <Field id="password" label="Password" error={errors.password?.message} hint={mode === "signup" ? "At least 10 characters" : undefined}>
              <Input id="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} {...register("password")} />
            </Field>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" loading={isSubmitting}>{mode === "signup" ? "Create account" : "Sign in"}</Button>
          </form>
          <button className="mt-5 text-sm text-cyan" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(null); }}>
            {mode === "signup" ? "Already have an account? Sign in" : "New here? Create a developer account"}
          </button>
        </Card>
        {demos.length > 0 && (
          <Card className="mt-5 p-6" data-testid="demo-accounts">
            <h2 className="font-semibold">Demo accounts</h2>
            <p className="mb-4 mt-1 text-xs text-muted">For testing on the simulated chain: wallets are verified and agents are registered already. No real funds, no wallet extension needed.</p>
            <ul className="grid gap-2.5">
              {demos.map((a) => { const Icon = PERSONA_ICON[a.persona] ?? Store; return (
                <li key={a.persona}>
                  <button type="button" disabled={demoBusy !== null} onClick={() => demoSignIn(a)} data-testid={`demo-${a.persona}`}
                    className="glass glass-interactive flex w-full items-center gap-3 px-3.5 py-3 text-left disabled:opacity-60">
                    <span className="icon-chip h-9 w-9 shrink-0"><Icon className="h-4 w-4 text-cyan" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">Continue as {a.name} <span className="font-normal text-muted">({a.persona})</span></span>
                      <span className="block text-xs leading-relaxed text-muted">{a.summary}</span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-400">{a.email}</span>
                    </span>
                    {demoBusy === a.persona && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-label="Signing in" />}
                  </button>
                </li>
              ); })}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
