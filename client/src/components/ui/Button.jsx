import React, { forwardRef } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/cn";

const VARIANT_CLASSES = {
  primary:
    "bg-[#FF8A2A] hover:bg-[#E57416] text-white shadow-sm hover:shadow-md border border-transparent",
  navy:
    "bg-[#1B2A47] hover:bg-[#111C30] text-white shadow-sm hover:shadow-md border border-transparent",
  secondary:
    "bg-white hover:bg-slate-50 text-[#1B2A47] border border-slate-200 shadow-xs hover:border-slate-300",
  outline:
    "bg-transparent hover:bg-slate-50 text-[#1B2A47] border border-slate-300 hover:border-[#1B2A47]",
  ghost:
    "bg-transparent hover:bg-slate-100 text-[#1B2A47] border border-transparent",
  danger:
    "bg-rose-600 hover:bg-rose-700 text-white shadow-sm border border-transparent",
};

const SIZE_CLASSES = {
  sm: "min-h-[44px] px-3.5 py-2 text-xs rounded-xl",
  md: "min-h-[44px] px-4 py-2.5 text-sm rounded-xl",
  lg: "min-h-[48px] px-6 py-3 text-base rounded-2xl",
};

export const Button = forwardRef(
  (
    {
      children,
      variant = "primary",
      size = "md",
      isLoading = false,
      disabled = false,
      error = false,
      type = "button",
      className = "",
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading;
    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading || undefined}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-semibold transition-all duration-200 active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100 select-none",
          VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
          SIZE_CLASSES[size] || SIZE_CLASSES.md,
          error && "ring-2 ring-rose-500 border-rose-500",
          className
        )}
        {...props}
      >
        {isLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
