"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { AdminRequestError } from "@/hooks/use-admin-resource";
import {
  AlertEvaluationResultSchema,
  AlertListResponseSchema,
  type AlertEvaluationResult,
  type AlertListResponse,
} from "@/lib/api/schemas";

export type AlertFilters = {
  status?: string;
  severity?: string;
  kind?: string;
  source?: string;
  assigned_to?: string;
  limit?: number;
  offset?: number;
};

export function buildAlertListParams(filters: AlertFilters = {}): URLSearchParams {
  const params = new URLSearchParams();
  // "all" is sent, not omitted: the backend defaults a missing status to "open",
  // so omitting it returned open alerts under an "All statuses" label.
  if (filters.status) params.set("status", filters.status);
  if (filters.severity && filters.severity !== "all") params.set("severity", filters.severity);
  if (filters.kind?.trim()) params.set("kind", filters.kind.trim());
  if (filters.source && filters.source !== "all") params.set("source", filters.source.trim());
  if (filters.assigned_to && filters.assigned_to !== "all") params.set("assigned_to", filters.assigned_to);
  params.set("limit", String(filters.limit ?? 50));
  params.set("offset", String(filters.offset ?? 0));
  return params;
}

async function fetchAlertList(query: URLSearchParams, signal?: AbortSignal): Promise<AlertListResponse> {
  const response = await fetch(`/api/broka/admin/alerts?${query.toString()}`, {
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string; code?: string };
  if (!response.ok) throw new AdminRequestError(payload.message ?? "Unable to load alerts.", response.status, payload.code);
  return AlertListResponseSchema.parse(payload);
}

export function useAdminAlerts(filters: AlertFilters = {}, enabled = true) {
  const query = buildAlertListParams(filters);
  return useQuery<AlertListResponse>({
    queryKey: ["broka-admin", "alerts", query.toString()],
    enabled,
    queryFn: ({ signal }) => fetchAlertList(query, signal),
    // Keep the previous page on screen during filter changes so the filter
    // bar (and keyboard focus on the <select> being changed) never unmounts.
    placeholderData: keepPreviousData,
  });
}

export function useUnreadAlerts(enabled = true) {
  const query = buildAlertListParams({ status: "open", limit: 1, offset: 0 });
  return useQuery<number>({
    queryKey: ["broka-admin", "alerts-unread"],
    enabled,
    queryFn: async ({ signal }) => (await fetchAlertList(query, signal)).unread,
  });
}

async function postAlertAction(path: string, body?: unknown, idempotencyKey?: string): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["X-Idempotency-Key"] = idempotencyKey;
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: Object.keys(headers).length ? headers : undefined,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { message?: string; code?: string };
  if (!response.ok) throw new AdminRequestError(payload.message ?? "The alert action could not be completed.", response.status, payload.code);
  return payload as Record<string, unknown>;
}

function invalidateAlertCaches(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ["broka-admin", "alerts"] });
  // A separate key, not a child of "alerts": the header badge kept the
  // old unread count until the next poll.
  void queryClient.invalidateQueries({ queryKey: ["broka-admin", "alerts-unread"] });
}

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `alert-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useAcknowledgeAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason?: string }) =>
      postAlertAction(
        `/api/broka/admin/alerts/${encodeURIComponent(id)}/acknowledge`,
        reason?.trim() ? { reason: reason.trim() } : {},
        newIdempotencyKey(),
      ),
    onSuccess: () => invalidateAlertCaches(queryClient),
  });
}

export function useResolveAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    // Resolution is naturally idempotent on the backend (resolving an already
    // resolved alert is a no-op), so no idempotency header is required.
    mutationFn: ({ id, notes, reason }: { id: number; notes?: string; reason?: string }) => {
      const body: Record<string, string> = {};
      if (notes?.trim()) body.notes = notes.trim();
      if (reason?.trim()) body.reason = reason.trim();
      return postAlertAction(`/api/broka/admin/alerts/${encodeURIComponent(id)}/resolve`, body);
    },
    onSuccess: () => invalidateAlertCaches(queryClient),
  });
}

export function useAssignAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, assignee_id }: { id: number; assignee_id: string | null }) =>
      postAlertAction(`/api/broka/admin/alerts/${encodeURIComponent(id)}/assign`, { assignee_id }),
    onSuccess: () => invalidateAlertCaches(queryClient),
  });
}

export function useEvaluateAlerts() {
  const queryClient = useQueryClient();
  return useMutation<AlertEvaluationResult>({
    mutationFn: async () => {
      const payload = await postAlertAction("/api/broka/admin/alerts/evaluate", {});
      return AlertEvaluationResultSchema.parse(payload);
    },
    onSuccess: () => invalidateAlertCaches(queryClient),
  });
}
