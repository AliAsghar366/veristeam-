"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/stores/toasts";
import { ApiError } from "@/lib/api";

/** Run a mutation with uniform error toasts and a broad cache refresh afterwards. */
export function useAction<A, R>(fn: (a: A) => Promise<R>, opts: { success?: string; onSuccess?: (r: R) => void } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => { if (opts.success) toast({ tone: "success", title: opts.success }); opts.onSuccess?.(r); },
    onError: (e: unknown) => toast({ tone: "error", title: e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Action failed" }),
    onSettled: () => { qc.invalidateQueries(); },
  });
}
