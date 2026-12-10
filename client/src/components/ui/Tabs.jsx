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
        "inline-flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200/80",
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
              "min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed",
              isActive
                ? "bg-[#1B2A47] text-white shadow-xs"
                : "text-slate-600 hover:text-[#1B2A47] hover:bg-white/70"
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge != null && (
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-full text-[10px] font-bold",
                  isActive ? "bg-[#FF8A2A] text-white" : "bg-slate-200 text-[#1B2A47]"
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
