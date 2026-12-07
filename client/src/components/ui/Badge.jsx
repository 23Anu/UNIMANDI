import React from "react";
import { cn } from "../../lib/cn";

const VARIANT_STYLES = {
  neutral: "bg-slate-100 text-[#1B2A47] border-slate-200",
  navy: "bg-[#1B2A47] text-white border-transparent",
  orange: "bg-[#FF8A2A]/15 text-[#C25A0A] border-[#FF8A2A]/35",
  success: "bg-emerald-50 text-emerald-700 border-emerald-500/30",
  warning: "bg-amber-50 text-amber-800 border-amber-400/40",
  danger: "bg-rose-50 text-rose-700 border-rose-300",
};

export const Badge = ({
  children,
  variant = "neutral",
  className = "",
  ...props
}) => {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border shrink-0",
        VARIANT_STYLES[variant] || VARIANT_STYLES.neutral,
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};
