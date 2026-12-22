import React from "react";
import { Zap } from "lucide-react";
import { Chip } from "../ui";

const QUICK_PROMPTS = [
  "Is this still available?",
  "Can we meet near SAC / Library?",
  "Can you do a quick student discount?",
  "Is the condition good?",
  "I can pick it up today after class!",
  "What time are you free?",
];

export const QuickReplies = ({ onSelectPrompt }) => {
  return (
    <div className="py-2.5 px-3.5 border-t border-slate-200 bg-slate-50 flex items-center gap-2 overflow-x-auto no-scrollbar">
      <div className="flex items-center gap-1 text-xs font-semibold text-slate-500 shrink-0 pr-1">
        <Zap className="w-3.5 h-3.5 text-brand-navy" aria-hidden="true" />
        <span>Quick:</span>
      </div>
      {QUICK_PROMPTS.map((prompt, i) => (
        <Chip
          key={i}
          onClick={() => onSelectPrompt(prompt)}
          className="rounded-full font-medium text-slate-700 hover:text-brand-orange shrink-0 shadow-sm"
        >
          {prompt}
        </Chip>
      ))}
    </div>
  );
};
