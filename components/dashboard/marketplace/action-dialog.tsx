"use client";

import { FormEvent, useState } from "react";

import { DialogShell, FieldLabel, FormError, inputClass } from "@/components/dashboard/security/dialog-shell";
import { CANCELLED_REAUTH_MESSAGE } from "./governed";

export type ActionField =
  | {
      name: string;
      label: string;
      type: "textarea" | "text" | "datetime-local" | "date";
      required?: boolean;
      placeholder?: string;
      defaultValue?: string;
      hint?: string;
    }
  | {
      name: string;
      label: string;
      type: "select";
      options: Array<{ value: string; label: string }>;
      required?: boolean;
      defaultValue?: string;
      hint?: string;
    };

export function ActionDialog({
  title,
  subtitle,
  fields,
  submitLabel,
  onClose,
  onSubmit,
}: {
  title: string;
  subtitle?: string;
  fields: ActionField[];
  submitLabel: string;
  onClose: () => void;
  onSubmit: (values: Record<string, string>) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const field of fields) initial[field.name] = field.defaultValue ?? (field.type === "select" ? field.options[0]?.value ?? "" : "");
    return initial;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    for (const field of fields) {
      if (field.required && !String(values[field.name] ?? "").trim()) {
        setError(`${field.label} is required.`);
        return;
      }
    }
    setBusy(true);
    setError("");
    setPaused(false);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "The action could not be completed.";
      if (message === CANCELLED_REAUTH_MESSAGE) {
        setPaused(true);
        setError(message);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogShell title={title} subtitle={subtitle} onClose={busy ? () => undefined : onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {fields.map((field) => (
          <label key={field.name} className="block">
            <FieldLabel>{field.label}{field.required ? " *" : ""}</FieldLabel>
            {field.type === "textarea" ? (
              <textarea
                rows={3}
                value={values[field.name] ?? ""}
                onChange={(event) => setValues((prev) => ({ ...prev, [field.name]: event.target.value }))}
                placeholder={field.placeholder}
                className="w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-700 focus:border-[#8b75ff]/45"
              />
            ) : field.type === "select" ? (
              <select
                value={values[field.name] ?? ""}
                onChange={(event) => setValues((prev) => ({ ...prev, [field.name]: event.target.value }))}
                className={inputClass}
              >
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            ) : (
              <input
                type={field.type}
                value={values[field.name] ?? ""}
                onChange={(event) => setValues((prev) => ({ ...prev, [field.name]: event.target.value }))}
                placeholder={field.placeholder}
                className={inputClass}
              />
            )}
            {field.hint ? <span className="mt-1 block text-[11px] leading-4 text-slate-500">{field.hint}</span> : null}
          </label>
        ))}
        <FormError message={error} />
        {paused ? <p className="text-[11px] text-amber-200">Step-up verification is required before this action runs.</p> : null}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:text-white disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-[#8b75ff] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7a63ff] disabled:opacity-50">
            {busy ? "Working…" : submitLabel}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
