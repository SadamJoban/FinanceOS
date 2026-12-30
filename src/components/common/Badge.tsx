import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "income" | "expense" | "transfer" | "investment" | "warning" | "danger" | "primary";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-white/5 text-text-secondary border-border",
  income: "bg-income/10 text-income border-income/25",
  expense: "bg-expense/10 text-expense border-expense/25",
  transfer: "bg-transfer/10 text-transfer border-transfer/25",
  investment: "bg-investment/10 text-investment border-investment/25",
  warning: "bg-warning/10 text-warning border-warning/25",
  danger: "bg-danger/10 text-danger border-danger/25",
  primary: "bg-primary-soft text-primary-300 border-primary-500/30",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-xs border px-2 py-0.5 text-[11px] font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
