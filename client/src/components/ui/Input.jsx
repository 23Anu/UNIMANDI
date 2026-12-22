import React, { forwardRef, useId } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/cn";

export const Input = forwardRef(
  (
    {
      id,
      label,
      hint,
      error,
      isLoading = false,
      disabled = false,
      leftIcon,
      rightIcon,
      className = "",
      inputClassName = "",
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const inputId = id || autoId;

    return (
      <div className={cn("w-full text-left", className)}>
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-brand-navy mb-1.5"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="absolute left-3.5 text-slate-400 pointer-events-none flex items-center">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            disabled={disabled || isLoading}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
            className={cn(
              "w-full min-h-[44px] px-3.5 py-2.5 bg-white border rounded-control text-sm text-brand-navy placeholder:text-slate-400 transition-colors disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed",
              leftIcon && "pl-10",
              (rightIcon || isLoading) && "pr-10",
              error
                ? "border-danger focus:border-danger focus:ring-2 focus:ring-danger/25"
                : "border-slate-200 hover:border-slate-300 focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/25",
              inputClassName
            )}
            {...props}
          />
          {isLoading ? (
            <span className="absolute right-3.5 text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            </span>
          ) : (
            rightIcon && <span className="absolute right-3.5 text-slate-400">{rightIcon}</span>
          )}
        </div>
        {error ? (
          <p id={`${inputId}-error`} role="alert" className="mt-1 text-xs font-medium text-danger-dark">
            {error}
          </p>
        ) : (
          hint && (
            <p id={`${inputId}-hint`} className="mt-1 text-xs text-slate-500">
              {hint}
            </p>
          )
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
