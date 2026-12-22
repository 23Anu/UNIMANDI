import React from "react";
import { BookOpen, Cpu, CircuitBoard, Home, Tag, Layers } from "lucide-react";
import { useListings } from "../../context/ListingsContext";
import { Chip } from "../ui";

const QUICK_FILTER_CHIPS = [
  { id: "All", label: "All", cat: "All", sub: "All Items", icon: Layers },
  { id: "Books", label: "Books", cat: "Books & Notes", sub: "All Books & Notes", icon: BookOpen },
  { id: "Electronics", label: "Electronics", cat: "Electronics & Tech", sub: "All Electronics", icon: Cpu },
  { id: "Lab", label: "Lab", cat: "Project & Lab Parts", sub: "All Project Parts", icon: CircuitBoard },
  { id: "Hostel", label: "Hostel", cat: "Hostel & PG Living", sub: "All Campus Hostels & PGs", icon: Home },
  { id: "Under500", label: "Under ₹500", cat: "All", sub: "Under ₹500", icon: Tag },
];

export const StickyFilterChips = () => {
  const {
    selectedCategory,
    selectedSubcategory,
    setSelectedCategory,
    setSelectedSubcategory,
    resetFilters,
  } = useListings();

  const isChipSelected = (chip) => {
    if (chip.id === "Under500") return selectedSubcategory === "Under ₹500";
    if (chip.id === "All") return selectedCategory === "All" && selectedSubcategory === "All Items";
    return selectedCategory === chip.cat;
  };

  const handleChipClick = (chip) => {
    if (chip.id === "All") {
      resetFilters();
      return;
    }
    if (chip.id === "Under500") {
      setSelectedCategory("All");
      setSelectedSubcategory(selectedSubcategory === "Under ₹500" ? "All Items" : "Under ₹500");
      return;
    }
    setSelectedCategory(chip.cat);
  };

  return (
    <div className="sticky top-16 z-30 -mx-4 sm:mx-0 px-4 sm:px-0 py-2.5 mb-4 bg-brand-canvas/95 backdrop-blur-md border-b border-slate-200/70">
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {QUICK_FILTER_CHIPS.map((chip) => {
          const Icon = chip.icon;
          return (
            <Chip
              key={chip.id}
              selected={isChipSelected(chip)}
              onClick={() => handleChipClick(chip)}
              icon={<Icon className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              {chip.label}
            </Chip>
          );
        })}
      </div>
    </div>
  );
};
