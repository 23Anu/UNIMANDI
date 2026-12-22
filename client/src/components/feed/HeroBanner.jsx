import React from "react";
import { Compass, PlusCircle, ShieldCheck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Button } from "../ui";

export const HeroBanner = ({ onBrowseClick, onPostClick }) => {
  const { currentUser } = useAuth();

  return (
    <section
      aria-label="UniMandi campus marketplace overview"
      className="rounded-card bg-white border border-slate-200 shadow-card p-4 sm:p-6 mb-4 text-left"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
            <ShieldCheck className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
            <span>
              {currentUser?.college || "Verified Campus Marketplace"} · Zero broker fees
            </span>
          </div>

          <h1 className="font-heading text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-brand-navy leading-snug">
            Buy, sell &amp; rent directly from campus peers.
          </h1>

          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
            Find semester textbooks, calculators, lab kits, and hostel essentials from verified students.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <Button variant="primary" size="md" onClick={onPostClick} className="flex-1 sm:flex-initial whitespace-nowrap">
            <PlusCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Post an Item</span>
          </Button>
          <Button variant="secondary" size="md" onClick={onBrowseClick} className="flex-1 sm:flex-initial whitespace-nowrap">
            <Compass className="w-4 h-4 text-brand-navy shrink-0" aria-hidden="true" />
            <span>Browse</span>
          </Button>
        </div>
      </div>
    </section>
  );
};
