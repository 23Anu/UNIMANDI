import React, { forwardRef } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/cn";

const VARIANT_CLASSES = {
  primary:
    "bg-brand-orange hover:bg-brand-orange-hover text-white shadow-sm hover:shadow-md border border-transparent",
  navy:
    "bg-brand-navy hover:bg-brand-navy-dark text-white shadow-sm hover:shadow-md border border-transparent",
  secondary:
    "bg-white hover:bg-slate-50 text-brand-navy border border-slate-200 shadow-sm hover:border-slate-300",
  outline:
    "bg-transparent hover:bg-slate-50 text-brand-navy border border-slate-300 hover:border-brand-navy",
  ghost:
    "bg-transparent hover:bg-slate-100 text-brand-navy border border-transparent",
  success:
    "bg-success hover:bg-success-dark text-white shadow-sm border border-transparent",
  danger:
    "bg-danger hover:bg-danger-dark text-white shadow-sm border border-transparent",
  dangerSoft:
    "bg-danger-light hover:bg-rose-100 text-danger-dark border border-danger-border",
};

const SIZE_CLASSES = {
  sm: "min-h-[44px] px-3.5 py-2 text-xs rounded-xl",
  md: "min-h-[44px] px-4 py-2.5 text-sm rounded-xl",
  lg: "min-h-[48px] px-6 py-3 text-base rounded-2xl",
  icon: "min-w-[44px] min-h-[44px] p-2 text-sm rounded-xl",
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
          error && "ring-2 ring-danger border-danger",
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
