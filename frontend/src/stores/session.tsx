"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { session } from "@/lib/api";
import { authService } from "@/services";
import type { Token, User } from "@/types/api";

interface Ctx { user: User | null; ready: boolean; signIn: (t: Token) => void; signOut: () => void }
const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    let alive = true;
    if (!session.get()) { setReady(true); return; }
    authService.me().then((u) => alive && setUser(u)).catch(() => session.set(null)).finally(() => alive && setReady(true));
    return () => { alive = false; };
  }, []);

  const signOut = useCallback(() => { session.set(null); setUser(null); qc.clear(); }, [qc]);
  const signIn = useCallback((t: Token) => { session.set(t.access_token); setUser(t.user); }, []);

  useEffect(() => {
    const h = () => { setUser(null); qc.clear(); };
    window.addEventListener("vs:unauthorized", h);
    return () => window.removeEventListener("vs:unauthorized", h);
  }, [qc]);

  const value = useMemo(() => ({ user, ready, signIn, signOut }), [user, ready, signIn, signOut]);
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error("useSession outside SessionProvider");
  return c;
}
