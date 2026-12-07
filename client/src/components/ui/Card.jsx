import React from "react";
import { cn } from "../../lib/cn";

export const Card = ({
  children,
  interactive = false,
  padding = "md",
  className = "",
  ...props
}) => {
  const paddingClass =
    padding === "none" ? "" : padding === "sm" ? "p-3.5" : padding === "lg" ? "p-6" : "p-4 sm:p-5";

  return (
    <div
      className={cn(
        "bg-white rounded-2xl border border-slate-200/90 shadow-card text-[#1B2A47]",
        interactive &&
          "hover:shadow-card-hover hover:border-[#FF8A2A]/50 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer",
        paddingClass,
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};
