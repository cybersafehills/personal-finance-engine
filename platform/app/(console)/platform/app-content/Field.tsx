import type { ReactNode } from "react";
import { inputCls } from "../../../../components/ui/primitives";

export const field = `${inputCls} w-full`, area = `${inputCls} h-auto w-full py-2`;
export function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return <label className={`block text-sm ${className}`}><span className="mb-1 block text-text-2">{label}</span>{children}{hint ? <span className="mt-1 block text-xs text-text-3">{hint}</span> : null}</label>;
}
