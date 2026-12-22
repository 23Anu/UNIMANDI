import React from "react";
import {
  Bike,
  BookOpen,
  CircuitBoard,
  Cpu,
  FileText,
  Flame,
  Home,
  Layers,
  Sparkles,
  Star,
  Tag,
  Trophy,
  Zap,
} from "lucide-react";
import { CATEGORIES, CATEGORY_TREE } from "../../data/seedListings";
import { useListings } from "../../context/ListingsContext";
import { Chip } from "../ui";

const CATEGORY_ICONS = {
  All: Layers,
  "Books & Notes": BookOpen,
  "Question Banks & Solutions": FileText,
  "Electronics & Tech": Cpu,
  "Project & Lab Parts": CircuitBoard,
  "Hostel & PG Living": Home,
  "Cycles & Campus Commute": Bike,
  "Sports & Hobbies": Trophy,
  "Other / Miscellaneous": Sparkles,
};

const getSubcategoryIcon = (subcat) => {
  if (subcat.includes("Urgent")) return Flame;
  if (subcat.includes("Senior")) return Star;
  if (subcat.includes("Under ₹500")) return Tag;
  if (subcat.includes("Rentals")) return Zap;
  return null;
};

export const CategoryBar = () => {
  const {
    selectedCategory,
    setSelectedCategory,
    selectedSubcategory,
    setSelectedSubcategory,
  } = useListings();

  const currentSubcategories = CATEGORY_TREE[selectedCategory]?.subcategories || [];

  return (
    <div className="mb-4 space-y-2.5 text-left" aria-label="Category filters">
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {CATEGORIES.map((cat) => {
          const Icon = CATEGORY_ICONS[cat] || Layers;
          const isSelected = selectedCategory === cat;
          const isComingSoon = Boolean(CATEGORY_TREE[cat]?.comingSoon);

          return (
            <Chip
              key={cat}
              selected={isSelected}
              disabled={isComingSoon}
              onClick={() => !isComingSoon && setSelectedCategory(cat)}
              icon={<Icon className="w-4 h-4 shrink-0" aria-hidden="true" />}
            >
              {isComingSoon ? `${cat} (Soon)` : cat}
            </Chip>
          );
        })}
      </div>

      {currentSubcategories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {currentSubcategories.map((subcat) => {
            const isSubSelected = selectedSubcategory === subcat;
            const SubIcon = getSubcategoryIcon(subcat);

            return (
              <Chip
                key={subcat}
                selected={isSubSelected}
                onClick={() => {
                  if (isSubSelected && !subcat.startsWith("All")) {
                    setSelectedSubcategory(currentSubcategories[0] || "All Items");
                  } else {
                    setSelectedSubcategory(subcat);
                  }
                }}
                icon={SubIcon ? <SubIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> : null}
                className={
                  isSubSelected
                    ? "bg-brand-navy text-white border-brand-navy"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-white"
                }
              >
                {subcat}
              </Chip>
            );
          })}
        </div>
      )}
    </div>
  );
};
