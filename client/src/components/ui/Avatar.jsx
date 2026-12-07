import React, { useState } from "react";
import { cn } from "../../lib/cn";

const SIZE_MAP = {
  sm: "w-8 h-8 text-xs",
  md: "w-10 h-10 text-sm",
  lg: "w-12 h-12 text-base",
  xl: "w-16 h-16 text-lg",
};

export const Avatar = ({
  src,
  alt,
  name = "Student",
  size = "md",
  isOnline = false,
  className = "",
}) => {
  const [imgError, setImgError] = useState(false);
  const initials = (name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  return (
    <div className={cn("relative inline-flex shrink-0", className)}>
      {src && !imgError ? (
        <img
          src={src}
          alt={alt || name}
          onError={() => setImgError(true)}
          className={cn(
            "rounded-2xl object-cover ring-1 ring-slate-200 bg-slate-100",
            SIZE_MAP[size] || SIZE_MAP.md
          )}
        />
      ) : (
        <div
          aria-label={alt || name}
          className={cn(
            "rounded-2xl bg-[#1B2A47] text-white font-bold flex items-center justify-center ring-1 ring-slate-200",
            SIZE_MAP[size] || SIZE_MAP.md
          )}
        >
          {initials}
        </div>
      )}
      {isOnline && (
        <span
          aria-label="Online"
          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white"
        />
      )}
    </div>
  );
};
