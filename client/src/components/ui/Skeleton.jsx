import React from "react";
import { cn } from "../../lib/cn";

export const Skeleton = ({ className = "" }) => (
  <div
    aria-hidden="true"
    className={cn("animate-pulse rounded-control bg-slate-200/80", className)}
  />
);

export const ListingGridSkeleton = ({ count = 8 }) => (
  <div
    className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5"
    aria-label="Loading listings"
  >
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="bg-white rounded-card border border-slate-200/80 overflow-hidden p-3 space-y-3"
      >
        <Skeleton className="w-full h-44 rounded-control" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <div className="flex items-center justify-between pt-2">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-8 w-24 rounded-control" />
        </div>
      </div>
    ))}
  </div>
);

export const ListSkeleton = ({ rows = 4 }) => (
  <div className="space-y-3" aria-label="Loading items">
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="p-4 rounded-card bg-white border border-slate-200/80 flex items-center gap-3"
      >
        <Skeleton className="w-12 h-12 rounded-control shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
    ))}
  </div>
);
