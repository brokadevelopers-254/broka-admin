import type { ReactNode } from "react";

import { formatDateTime } from "@/lib/format";
import { StatusBadge, type Tone } from "@/components/ui/primitives";

export function fmtKesMinor(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "—";
  return `KES ${(minor / 100).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtKes(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  return `KES ${amount.toLocaleString("en-KE", { maximumFractionDigits: 2 })}`;
}

export function when(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : formatDateTime(value);
}

export function statusTone(status: string): Tone {
  if (["approved", "active", "visible", "completed", "resolved", "current", "verified", "passed"].includes(status)) return "success";
  if (["suspended", "rejected", "hidden", "failed", "expired", "deleted"].includes(status)) return "danger";
  if (["under_review", "restricted", "pending", "scheduled", "investigating", "open", "stale"].includes(status)) return "warning";
  return "info";
}

export function ToneTag({ value, label }: { value: string; label?: string }) {
  return <StatusBadge tone={statusTone(value)}>{(label ?? value).replaceAll("_", " ")}</StatusBadge>;
}

export function SectionCard({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="nx-panel relative p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          {subtitle ? <p className="mt-1 text-xs leading-5 text-slate-500">{subtitle}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <div className="mt-1 break-words text-xs text-slate-200">{children ?? "—"}</div>
    </div>
  );
}

export function btnClass(primary = false): string {
  return primary
    ? "rounded-lg bg-[#8b75ff] px-3 py-2 text-xs font-semibold text-white hover:bg-[#7a63ff] disabled:opacity-50"
    : "rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200 hover:bg-white/[0.07] hover:text-white disabled:opacity-50";
}
