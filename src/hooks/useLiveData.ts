/**
 * Live data hooks — Firestore subscriptions integrated with TanStack Query
 * caches. Each hook: useQuery for initial/refresh state + onSnapshot writes
 * updates into the same cache key so the UI is realtime and testable.
 */

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { observeAccounts, listAccounts } from "@/repositories/account.repo";
import { observeCategories, listCategories, type CategoryRecord } from "@/repositories/category.repo";
import { listAllBudgets, observeBudgets, type BudgetRecord } from "@/repositories/budget.repo";
import {
  listRecentTransactions,
  observeRecentTransactions,
} from "@/repositories/transaction.repo";
import type { FinancialAccount, LedgerTransaction } from "@/types";

export function useAccounts(wsId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["accounts", wsId],
    queryFn: () => listAccounts(wsId as string),
    enabled: !!wsId,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!wsId) return undefined;
    return observeAccounts(
      wsId,
      (accounts) => queryClient.setQueryData(["accounts", wsId], accounts),
      () => undefined,
    );
  }, [wsId, queryClient]);

  return {
    data: (query.data as FinancialAccount[] | undefined) ?? undefined,
    isLoading: query.isLoading,
    error: query.error as Error | null,
    refetch: query.refetch,
  };
}

export function useCategories(wsId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["categories", wsId],
    queryFn: () => listCategories(wsId as string),
    enabled: !!wsId,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!wsId) return undefined;
    return observeCategories(
      wsId,
      (categories) => queryClient.setQueryData(["categories", wsId], categories),
      () => undefined,
    );
  }, [wsId, queryClient]);

  return {
    data: (query.data as CategoryRecord[] | undefined) ?? undefined,
    isLoading: query.isLoading,
    error: query.error as Error | null,
    refetch: query.refetch,
  };
}

export function useBudgets(wsId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["budgets", wsId],
    queryFn: () => listAllBudgets(wsId as string),
    enabled: !!wsId,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!wsId) return undefined;
    return observeBudgets(
      wsId,
      (budgets) => queryClient.setQueryData(["budgets", wsId], budgets),
      () => undefined,
    );
  }, [wsId, queryClient]);

  return {
    data: (query.data as BudgetRecord[] | undefined) ?? undefined,
    isLoading: query.isLoading,
    error: query.error as Error | null,
    refetch: query.refetch,
  };
}

export function useTransactions(wsId: string | null, max = 200) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["transactions", wsId, max],
    queryFn: () => listRecentTransactions(wsId as string, max),
    enabled: !!wsId,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!wsId) return undefined;
    return observeRecentTransactions(
      wsId,
      (transactions) => queryClient.setQueryData(["transactions", wsId, max], transactions),
      () => undefined,
      max,
    );
  }, [wsId, max, queryClient]);

  return {
    data: (query.data as LedgerTransaction[] | undefined) ?? undefined,
    isLoading: query.isLoading,
    error: query.error as Error | null,
    refetch: query.refetch,
  };
}
