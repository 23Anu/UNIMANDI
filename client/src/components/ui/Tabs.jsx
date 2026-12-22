import React from "react";
import { cn } from "../../lib/cn";

export const Tabs = ({
  tabs = [],
  activeTab,
  onChange,
  disabled = false,
  className = "",
}) => {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-card border border-slate-200/80",
        className
      )}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={disabled || tab.disabled}
            onClick={() => onChange(tab.id)}
            className={cn(
              "min-h-[44px] px-4 py-2 rounded-control text-xs sm:text-sm font-semibold transition-all inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed",
              isActive
                ? "bg-brand-navy text-white shadow-sm"
                : "text-slate-600 hover:text-brand-navy hover:bg-white/70"
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge != null && (
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-full text-xs font-bold",
                  isActive ? "bg-brand-orange text-white" : "bg-slate-200 text-brand-navy"
                )}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
