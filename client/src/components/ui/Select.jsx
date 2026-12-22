import React, { forwardRef, useId } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn";

export const Select = forwardRef(
  (
    {
      id,
      label,
      hint,
      error,
      isLoading = false,
      disabled = false,
      options = [],
      children,
      className = "",
      selectClassName = "",
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const selectId = id || autoId;

    return (
      <div className={cn("w-full text-left", className)}>
        {label && (
          <label
            htmlFor={selectId}
            className="block text-xs font-semibold text-brand-navy mb-1.5"
          >
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled || isLoading}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${selectId}-error` : hint ? `${selectId}-hint` : undefined}
            className={cn(
              "w-full min-h-[44px] appearance-none px-3.5 pr-9 py-2.5 bg-white border rounded-control text-sm text-brand-navy transition-colors disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed",
              error
                ? "border-danger focus:border-danger focus:ring-2 focus:ring-danger/25"
                : "border-slate-200 hover:border-slate-300 focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/25",
              selectClassName
            )}
            {...props}
          >
            {options.length > 0
              ? options.map((opt) =>
                  typeof opt === "string" ? (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ) : (
                    <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                      {opt.label}
                    </option>
                  )
                )
              : children}
          </select>
          <ChevronDown
            className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
        </div>
        {error ? (
          <p id={`${selectId}-error`} role="alert" className="mt-1 text-xs font-medium text-danger-dark">
            {error}
          </p>
        ) : (
          hint && (
            <p id={`${selectId}-hint`} className="mt-1 text-xs text-slate-500">
              {hint}
            </p>
          )
        )}
      </div>
    );
  }
);

Select.displayName = "Select";
