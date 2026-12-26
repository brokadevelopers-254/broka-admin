"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { AdminRequestError } from "@/hooks/use-admin-resource";
import { SnapshotCaptureOutSchema, type SnapshotCaptureOut } from "@/lib/api/phase4-schemas";

export function useCaptureSnapshot() {
  const queryClient = useQueryClient();
  return useMutation<SnapshotCaptureOut>({
    mutationFn: async () => {
      const response = await fetch("/api/broka/admin/intelligence/snapshots/capture", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await response.json().catch(() => ({}))) as { message?: string; code?: string };
      if (!response.ok) {
        throw new AdminRequestError(payload.message ?? "Snapshot capture failed.", response.status, payload.code);
      }
      return SnapshotCaptureOutSchema.parse(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["broka-admin", "intelligenceHistorical"] });
      void queryClient.invalidateQueries({ queryKey: ["broka-admin", "intelligenceWorkspace"] });
    },
  });
}
