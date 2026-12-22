import React from "react";
import { MessageSquare } from "lucide-react";
import { useChat } from "../../context/ChatContext";
import { Button } from "../ui";

export function FloatingChatButton({ onOpenChat }) {
  const { isChatOpen, totalUnreadCount } = useChat();

  // Hidden on mobile (< md) to avoid overlapping MobileBottomNav; mobile uses Navbar chat icon.
  if (isChatOpen) return null;

  return (
    <div className="hidden md:block fixed bottom-6 right-6 z-40">
      <Button
        variant="navy"
        onClick={onOpenChat}
        className="relative gap-2.5 px-4 py-3 rounded-2xl shadow-modal border border-slate-700 hover:border-brand-orange"
        title="Open Campus Deals & Chat Hub"
      >
        <div className="relative">
          <div className="w-8 h-8 rounded-xl bg-brand-orange text-white flex items-center justify-center">
            <MessageSquare className="w-4 h-4" />
          </div>
          {totalUnreadCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-brand-orange text-white text-xs font-bold flex items-center justify-center ring-2 ring-brand-navy">
              {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
            </span>
          )}
        </div>

        <div className="text-left">
          <span className="font-heading font-bold text-xs text-white block leading-tight">
            Deals &amp; Chat
          </span>
          <span className="text-xs text-slate-300 font-normal block leading-tight">
            Messages
          </span>
        </div>
      </Button>
    </div>
  );
}
