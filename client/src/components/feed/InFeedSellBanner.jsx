import React from "react";
import { PlusCircle } from "lucide-react";
import { Button } from "../ui";

export const InFeedSellBanner = ({ onPostClick }) => {
  return (
    <div className="col-span-full my-2 p-5 sm:p-6 rounded-card bg-brand-navy text-white border border-slate-700 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
      <div className="space-y-1 max-w-xl">
        <h3 className="font-heading font-bold text-base sm:text-lg text-white leading-snug">
          Have unused textbooks, calculators, or lab gear in your room?
        </h3>
        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
          List your item in under a minute and sell or rent directly to verified campus peers with zero fees.
        </p>
      </div>

      <div className="shrink-0">
        <Button variant="primary" size="md" onClick={onPostClick} className="w-full sm:w-auto">
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          <span>Post an Item</span>
        </Button>
      </div>
    </div>
  );
};
