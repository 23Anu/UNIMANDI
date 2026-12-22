import React from "react";
import { PackageOpen, PlusCircle, RotateCcw } from "lucide-react";
import { Button } from "./Button";

export const EmptyState = ({
  icon,
  title = "No campus items found",
  message = "Try adjusting your filters or search keywords to find what you need.",
  actionText = "Post an Item",
  onAction,
  secondaryText = "Reset Filters",
  onSecondaryAction,
  isError = false,
}) => {
  return (
    <div className="py-12 px-5 text-center max-w-md mx-auto bg-white rounded-card border border-dashed border-slate-300 shadow-sm">
      <div
        className={`w-14 h-14 rounded-card flex items-center justify-center mx-auto mb-4 ${
          isError ? "bg-danger-light text-danger-dark" : "bg-brand-orange/15 text-brand-orange"
        }`}
      >
        {icon || <PackageOpen className="w-7 h-7" aria-hidden="true" />}
      </div>

      <h3 className="text-lg sm:text-xl font-bold font-heading text-brand-navy mb-1.5">
        {title}
      </h3>

      <p className="text-sm text-slate-600 mb-6 leading-relaxed">{message}</p>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        {onAction && (
          <Button onClick={onAction} variant="primary" className="w-full sm:w-auto">
            {isError ? <RotateCcw className="w-4 h-4" /> : <PlusCircle className="w-4 h-4" />}
            <span>{actionText}</span>
          </Button>
        )}

        {onSecondaryAction && (
          <Button onClick={onSecondaryAction} variant="secondary" className="w-full sm:w-auto">
            <span>{secondaryText}</span>
          </Button>
        )}
      </div>
    </div>
  );
};
