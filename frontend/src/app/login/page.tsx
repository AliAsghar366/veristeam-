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

type F = { email: string; password: string };

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { signIn } = useSession();
  const [mode, setMode] = useState<"signin" | "signup">(params.get("mode") === "signup" ? "signup" : "signin");
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(authSchema) });

  const submit = handleSubmit(async (v) => {
    setError(null);
    try {
      const t = mode === "signup" ? await authService.register(v.email, v.password) : await authService.login(v.email, v.password);
      signIn(t);
      router.push("/dashboard");
    } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong"); }
  });

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <Card className="panel p-8">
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
      </div>
    </div>
  );
}

export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
