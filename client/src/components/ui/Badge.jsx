import React from "react";
import { Clock, CheckCheck, ShieldCheck } from "lucide-react";
import { cn } from "../../lib/cn";

const VARIANT_STYLES = {
  neutral: "bg-slate-100 text-brand-navy border-slate-200",
  navy: "bg-brand-navy text-white border-transparent",
  orange: "bg-brand-orange/15 text-orange-700 border-brand-orange/35",
  success: "bg-success-light text-success-dark border-success-border",
  warning: "bg-warning-light text-warning-dark border-warning-border",
  danger: "bg-danger-light text-danger-dark border-danger-border",
  info: "bg-info-light text-info-dark border-info-border",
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

export const StatusBadge = ({ status }) => {
  switch (status) {
    case "Available":
      return (
        <Badge variant="success" className="gap-1.5 py-1">
          <span className="w-2 h-2 rounded-full bg-success animate-pulse" aria-hidden="true" />
          Available
        </Badge>
      );
    case "Reserved":
      return (
        <Badge variant="warning" className="gap-1.5 py-1">
          <Clock className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
          Reserved
        </Badge>
      );
    case "Sold":
    case "Rented Out":
    case "Sold / Rented Out":
      return (
        <Badge variant="neutral" className="gap-1.5 py-1 bg-slate-200 border-slate-300">
          <CheckCheck className="w-3.5 h-3.5 text-brand-navy" aria-hidden="true" />
          {status}
        </Badge>
      );
    default:
      return <Badge variant="neutral">{status}</Badge>;
  }
};

export const VerifiedBadge = ({ isVerified, showText = true }) => {
  if (!isVerified) return null;
  return (
    <Badge
      title="College Verified Student"
      variant="success"
      className="px-2 font-medium"
    >
      <ShieldCheck className="w-3.5 h-3.5 text-success fill-success-light" aria-hidden="true" />
      {showText && <span>Verified</span>}
    </Badge>
  );
};

export const TypeBadge = ({ type }) => {
  const isRent = type === "Rent";
  return (
    <Badge
      variant={isRent ? "orange" : "navy"}
      className="rounded-md px-2 font-bold tracking-wide uppercase"
    >
      {type}
    </Badge>
  );
};
