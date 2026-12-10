import React from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "../../lib/cn";

const TOAST_STYLES = {
  info: "bg-[#1B2A47] text-white border-slate-700",
  success: "bg-emerald-700 text-white border-emerald-600",
  error: "bg-rose-700 text-white border-rose-600",
};

export const Toast = ({
  title,
  message,
  variant = "info",
  onClose,
  onClick,
  className = "",
}) => {
  const Icon = variant === "error" ? AlertTriangle : variant === "success" ? CheckCircle2 : Info;

  return (
    <div
      role="alert"
      className={cn(
        "p-3.5 rounded-2xl shadow-modal border flex items-start gap-3 text-left",
        TOAST_STYLES[variant] || TOAST_STYLES.info,
        onClick && "cursor-pointer",
        className
      )}
      onClick={onClick}
    >
      <Icon className="w-5 h-5 text-[#FF8A2A] shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {title && <h4 className="text-xs font-bold font-heading truncate">{title}</h4>}
        {message && <p className="text-xs text-slate-200 mt-0.5 line-clamp-2">{message}</p>}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          aria-label="Dismiss notification"
          className="min-w-[32px] min-h-[32px] rounded-lg text-slate-300 hover:text-white flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
