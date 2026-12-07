import React from "react";
import { cn } from "../../lib/cn";

export const Chip = ({
  children,
  selected = false,
  disabled = false,
  onClick,
  icon,
  className = "",
  ...props
}) => {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap",
        selected
          ? "bg-[#1B2A47] text-white border-[#1B2A47] shadow-xs"
          : "bg-white text-[#1B2A47] border-slate-200 hover:border-[#FF8A2A] hover:bg-orange-50/40",
        className
      )}
      {...props}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
};
