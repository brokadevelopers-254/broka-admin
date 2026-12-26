"use client";

import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

export function DialogShell({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`nx-panel relative my-auto max-h-[calc(100dvh-1.5rem)] w-full overflow-y-auto !rounded-2xl sm:max-h-[calc(100dvh-2rem)] p-4 sm:p-6 ${wide ? "max-w-2xl" : "max-w-lg"}`}>
        <button type="button" onClick={onClose} className="focus-ring absolute right-3 top-3 rounded-md p-1 text-slate-400 hover:bg-white/5 hover:text-slate-200 sm:right-4 sm:top-4" aria-label="Close">
          <X size={16} />
        </button>
        <h2 className="pr-8 text-sm font-semibold text-slate-100">{title}</h2>
        {subtitle ? <p className="mt-1 text-xs leading-5 text-slate-500">{subtitle}</p> : null}
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.13em] text-slate-500">{children}</span>;
}

export const inputClass =
  "h-10 w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 text-sm text-slate-100 outline-none placeholder:text-slate-700 focus:border-[#8b75ff]/45 focus:ring-2 focus:ring-[#8b75ff]/15";

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/[0.08] p-3 text-xs leading-5 text-rose-200">{message}</p>;
}
