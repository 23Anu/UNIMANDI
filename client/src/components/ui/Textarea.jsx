import React, { forwardRef, useId } from "react";
import { cn } from "../../lib/cn";

export const Textarea = forwardRef(
  (
    {
      id,
      label,
      hint,
      error,
      isLoading = false,
      disabled = false,
      rows = 3,
      className = "",
      textareaClassName = "",
      ...props
    },
    ref
  ) => {
    const autoId = useId();
    const textareaId = id || autoId;

    return (
      <div className={cn("w-full text-left", className)}>
        {label && (
          <label
            htmlFor={textareaId}
            className="block text-xs font-semibold text-brand-navy mb-1.5"
          >
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          disabled={disabled || isLoading}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${textareaId}-error` : hint ? `${textareaId}-hint` : undefined}
          className={cn(
            "w-full min-h-[88px] px-3.5 py-2.5 bg-white border rounded-control text-sm text-brand-navy placeholder:text-slate-400 transition-colors disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed",
            error
              ? "border-danger focus:border-danger focus:ring-2 focus:ring-danger/25"
              : "border-slate-200 hover:border-slate-300 focus:border-brand-orange focus:ring-2 focus:ring-brand-orange/25",
            textareaClassName
          )}
          {...props}
        />
        {error ? (
          <p id={`${textareaId}-error`} role="alert" className="mt-1 text-xs font-medium text-danger-dark">
            {error}
          </p>
        ) : (
          hint && (
            <p id={`${textareaId}-hint`} className="mt-1 text-xs text-slate-500">
              {hint}
            </p>
          )
        )}
      </div>
    );
  }
);

Textarea.displayName = "Textarea";
