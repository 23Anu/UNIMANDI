import React, { useEffect, useId } from "react";
import { X } from "lucide-react";
import { cn } from "../../lib/cn";

export const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = "max-w-xl",
  className = "",
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow || "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
    >
      <div
        className="fixed inset-0 bg-brand-navy/65 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className={cn(
          "relative w-full bg-brand-canvas rounded-card shadow-modal border border-slate-200 p-5 sm:p-6 z-10 my-6 overflow-hidden animate-reveal-up max-h-[90vh] flex flex-col text-left",
          maxWidth,
          className
        )}
      >
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/80 gap-3">
          <h2 id={titleId} className="text-lg sm:text-xl font-bold font-heading text-brand-navy tracking-tight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-control hover:bg-slate-100 text-slate-500 hover:text-brand-navy transition-colors flex items-center justify-center shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="pt-4 overflow-y-auto flex-1 pr-1">{children}</div>
      </div>
    </div>
  );
};
