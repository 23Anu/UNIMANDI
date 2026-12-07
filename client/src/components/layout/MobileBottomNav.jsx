import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { Home, Plus, MessageSquare, Store, Heart } from "lucide-react";
import { useChat } from "../../context/ChatContext";
import { useListings } from "../../context/ListingsContext";
import { useStore } from "../../context/StoreContext";

export const MobileBottomNav = ({
  onOpenPostModal,
  onOpenChatDrawer,
}) => {
  const navigate = useNavigate();
  const { totalUnreadCount } = useChat();
  const { wishlist } = useListings();
  const { studentOrders } = useStore();

  const pendingPassesCount = studentOrders.filter((o) =>
    ["pending_payment", "paid", "ready", "Pending Pickup", "Ready for Pickup"].includes(o.status)
  ).length;

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200 pb-safe"
    >
      <div className="flex items-center justify-around h-16 px-1 relative">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-w-[44px] min-h-[44px] py-1 transition-colors ${
              isActive ? "text-[#FF8A2A] font-bold" : "text-slate-500 hover:text-[#1B2A47]"
            }`
          }
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Home</span>
        </NavLink>

        <NavLink
          to="/store"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-w-[44px] min-h-[44px] py-1 transition-colors relative ${
              isActive ? "text-[#FF8A2A] font-bold" : "text-slate-500 hover:text-[#1B2A47]"
            }`
          }
        >
          <Store className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Store</span>
          {pendingPassesCount > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-0.5 bg-[#FF8A2A] text-white text-[9px] font-bold rounded-full flex items-center justify-center">
              {pendingPassesCount}
            </span>
          )}
        </NavLink>

        {/* Post Button (Raised Center CTA) */}
        <div className="relative -top-4">
          <button
            type="button"
            onClick={() => (onOpenPostModal ? onOpenPostModal() : navigate("/post"))}
            className="w-12 h-12 rounded-full bg-[#FF8A2A] hover:bg-[#E57416] text-white shadow-lg active:scale-95 transition-transform flex items-center justify-center border-4 border-[#FDFDFB]"
            aria-label="Post an item"
          >
            <Plus className="w-5 h-5 stroke-[3]" />
          </button>
        </div>

        <NavLink
          to="/saved"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-w-[44px] min-h-[44px] py-1 transition-colors relative ${
              isActive ? "text-[#FF8A2A] font-bold" : "text-slate-500 hover:text-[#1B2A47]"
            }`
          }
        >
          <Heart className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Saved</span>
          {wishlist.length > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-0.5 bg-[#FF8A2A] text-white text-[9px] font-bold rounded-full flex items-center justify-center">
              {wishlist.length}
            </span>
          )}
        </NavLink>

        <button
          type="button"
          onClick={onOpenChatDrawer}
          aria-label="Open Chats"
          className="flex flex-col items-center justify-center min-w-[44px] min-h-[44px] py-1 text-slate-500 hover:text-[#1B2A47] transition-colors relative"
        >
          <MessageSquare className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Chats</span>
          {totalUnreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-0.5 bg-[#FF8A2A] text-white text-[9px] font-bold rounded-full flex items-center justify-center">
              {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
            </span>
          )}
        </button>
      </div>
    </nav>
  );
};
