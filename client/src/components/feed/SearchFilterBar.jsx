import React, { useState } from "react";
import {
  Search,
  SlidersHorizontal,
  X,
  RotateCcw,
  ArrowUpDown,
  MapPin,
  Home,
} from "lucide-react";
import { useListings, CAMPUS_LOCATIONS } from "../../context/ListingsContext";
import { BRANCHES, GENDER_FILTERS } from "../../data/seedListings";
import { Button, Chip } from "../ui";

export const SearchFilterBar = () => {
  const {
    searchQuery,
    setSearchQuery,
    selectedType,
    setSelectedType,
    filterBranch,
    setFilterBranch,
    filterCondition,
    setFilterCondition,
    filterLocation,
    setFilterLocation,
    filterGender,
    setFilterGender,
    sortBy,
    setSortBy,
    selectedCategory,
    setSelectedCategory,
  } = useListings();

  const [showAdvanced, setShowAdvanced] = useState(false);

  const isHostelContext =
    selectedCategory === "Hostel & PG Living" ||
    searchQuery.toLowerCase().includes("pg") ||
    searchQuery.toLowerCase().includes("hostel") ||
    searchQuery.toLowerCase().includes("flat") ||
    searchQuery.toLowerCase().includes("room") ||
    searchQuery.toLowerCase().includes("roommate");

  const hasActiveFilters =
    searchQuery !== "" ||
    selectedType !== "All" ||
    filterBranch !== "All" ||
    filterCondition !== "All" ||
    filterLocation !== "All Campus Areas" ||
    filterGender !== "All" ||
    sortBy !== "relevance";

  const resetAllFilters = () => {
    setSearchQuery("");
    setSelectedType("All");
    setFilterBranch("All");
    setFilterCondition("All");
    setFilterLocation("All Campus Areas");
    setFilterGender("All");
    setSortBy("relevance");
    setSelectedCategory("All");
  };

  const activeAdvancedCount =
    (filterBranch !== "All" ? 1 : 0) +
    (filterCondition !== "All" ? 1 : 0) +
    (filterGender !== "All" ? 1 : 0);

  return (
    <div className="bg-white rounded-card border border-slate-200 p-3 sm:p-3.5 mb-4 shadow-sm space-y-2.5 text-left">
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        {/* Search Input */}
        <div className="relative flex-1 w-full">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search campus listings"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search textbooks, calculators, cycles, lab kits..."
            className="w-full min-h-[44px] pl-10 pr-11 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-xs sm:text-sm text-brand-navy placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-orange/30 focus:border-brand-orange transition-colors"
          />
          {searchQuery && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-0.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-brand-navy"
            >
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>

        {/* Location & Sort */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          <div className="relative w-full sm:w-auto">
            <MapPin
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none"
              aria-hidden="true"
            />
            <select
              aria-label="Filter by campus area"
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
              className="w-full sm:w-auto min-h-[44px] pl-7 pr-2 py-2 bg-slate-50 border border-slate-200 rounded-control text-xs font-semibold text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-orange/30 cursor-pointer"
            >
              {CAMPUS_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-auto">
            <ArrowUpDown
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none"
              aria-hidden="true"
            />
            <select
              aria-label="Sort listings"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="w-full sm:w-auto min-h-[44px] pl-7 pr-2 py-2 bg-slate-50 border border-slate-200 rounded-control text-xs font-semibold text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-orange/30 cursor-pointer"
            >
              <option value="relevance">Best Match</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="urgent">Urgent Deals</option>
              <option value="featured">Featured First</option>
            </select>
          </div>
        </div>

        {/* Type Toggle & Filters Drawer Button */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div
            className="flex items-center bg-slate-100 p-1 rounded-control border border-slate-200 flex-1 sm:flex-initial"
            role="group"
            aria-label="Listing type"
          >
            {["All", "Rent", "Sell"].map((type) => (
              <Button
                key={type}
                variant={selectedType === type ? "navy" : "ghost"}
                size="sm"
                onClick={() => setSelectedType(type)}
                className={`flex-1 sm:flex-initial min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  selectedType === type
                    ? "shadow-sm"
                    : "text-slate-600 hover:text-brand-navy"
                }`}
              >
                {type}
              </Button>
            ))}
          </div>

          <Button
            variant={showAdvanced || activeAdvancedCount > 0 ? "navy" : "secondary"}
            size="md"
            onClick={() => setShowAdvanced(!showAdvanced)}
            aria-expanded={showAdvanced}
            className="shrink-0 text-xs font-semibold"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>Filters{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ""}</span>
          </Button>
        </div>
      </div>

      {/* PG & Hostel Gender Filter Bar */}
      {(isHostelContext || filterGender !== "All") && (
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
            <span className="text-xs font-semibold text-slate-600 shrink-0 flex items-center gap-1.5">
              <Home className="w-3.5 h-3.5 text-brand-navy" aria-hidden="true" />
              <span>Room Type:</span>
            </span>

            {GENDER_FILTERS.map((g) => (
              <Chip
                key={g.id}
                selected={filterGender === g.id}
                onClick={() => setFilterGender(g.id)}
              >
                {g.label}
              </Chip>
            ))}
          </div>

          {filterGender !== "All" && (
            <span className="text-xs font-medium text-slate-600">
              Showing <strong className="text-brand-navy">{filterGender}</strong>
            </span>
          )}
        </div>
      )}

      {/* Advanced Filter Drawer */}
      {showAdvanced && (
        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 animate-reveal-up">
          <div>
            <label
              htmlFor="filter-gender-select"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Hostel / PG Gender
            </label>
            <select
              id="filter-gender-select"
              value={filterGender}
              onChange={(e) => setFilterGender(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-control text-xs font-semibold text-brand-navy"
            >
              {GENDER_FILTERS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-branch-select"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Academic Branch
            </label>
            <select
              id="filter-branch-select"
              value={filterBranch}
              onChange={(e) => setFilterBranch(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-control text-xs font-semibold text-brand-navy"
            >
              {BRANCHES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-condition-select"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Item Condition
            </label>
            <select
              id="filter-condition-select"
              value={filterCondition}
              onChange={(e) => setFilterCondition(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-control text-xs font-semibold text-brand-navy"
            >
              <option value="All">All Conditions</option>
              <option value="New">Brand New / Like New</option>
              <option value="Good">Good (Minor wear)</option>
              <option value="Fair">Fair (Usable condition)</option>
            </select>
          </div>

          <div className="flex items-end">
            <Button
              variant="secondary"
              size="md"
              onClick={resetAllFilters}
              disabled={!hasActiveFilters}
              className="w-full text-xs font-semibold"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reset All Filters</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
