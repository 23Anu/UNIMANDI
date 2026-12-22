import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { Home, Plus, Store, ShoppingBag, User } from "lucide-react";
import { useStore } from "../../context/StoreContext";
import { Button } from "../ui";

export const MobileBottomNav = ({
  onOpenPostModal,
}) => {
  const navigate = useNavigate();
  const { studentOrders } = useStore();

  const pendingPassesCount = studentOrders.filter((o) =>
    ["pending_payment", "paid", "ready", "Pending Pickup", "Ready for Pickup"].includes(o.status)
  ).length;

  const tabClass = ({ isActive }) =>
    `flex flex-col items-center justify-center min-w-[44px] min-h-[44px] py-1.5 transition-colors relative ${
      isActive ? "text-brand-orange font-semibold" : "text-slate-600 hover:text-brand-navy"
    }`;

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200 pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-16 px-1">
        <NavLink to="/" end className={tabClass}>
          <Home className="w-5 h-5" />
          <span className="text-xs mt-0.5 leading-none">Home</span>
        </NavLink>

        <NavLink to="/store" className={tabClass}>
          <Store className="w-5 h-5" />
          <span className="text-xs mt-0.5 leading-none">Store</span>
        </NavLink>

        {/* Single primary mobile CTA */}
        <div className="flex items-center justify-center relative -top-3">
          <Button
            variant="primary"
            size="icon"
            onClick={() => (onOpenPostModal ? onOpenPostModal() : navigate("/post"))}
            className="w-12 h-12 rounded-full shadow-lg border-4 border-brand-canvas"
            aria-label="Post an item"
          >
            <Plus className="w-5 h-5 stroke-[2.75]" />
          </Button>
        </div>

        <NavLink to="/orders" className={tabClass}>
          <ShoppingBag className="w-5 h-5" />
          <span className="text-xs mt-0.5 leading-none">Orders</span>
          {pendingPassesCount > 0 && (
            <span className="absolute top-0.5 right-2 min-w-[18px] h-[18px] px-1 bg-brand-orange text-white text-xs font-bold rounded-full flex items-center justify-center leading-none">
              {pendingPassesCount}
            </span>
          )}
        </NavLink>

        <NavLink to="/profile" className={tabClass}>
          <User className="w-5 h-5" />
          <span className="text-xs mt-0.5 leading-none">Profile</span>
        </NavLink>
      </div>
    </nav>
  );
};
