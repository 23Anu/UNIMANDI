import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  PlusCircle,
  MessageSquare,
  User,
  ShieldCheck,
  ChevronDown,
  LogOut,
  Heart,
  Store,
  ShoppingBag,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useListings } from "../../context/ListingsContext";
import { useStore } from "../../context/StoreContext";

export const Navbar = ({
  onOpenPostModal,
  onOpenChatDrawer,
  onOpenProfileView,
}) => {
  const navigate = useNavigate();
  const { currentUser, registeredUsers = [], switchUser, logout } = useAuth();
  const { totalUnreadCount } = useChat();
  const { wishlist } = useListings();
  const { orders } = useStore();
  const [showPersonaMenu, setShowPersonaMenu] = useState(false);

  const isStoreManager =
    currentUser?.role === "merchant" || currentUser?.id === "user_kampus_store";
  const isAdmin = currentUser?.role === "admin";
  const pendingOrdersCount =
    orders?.filter((o) =>
      ["pending_payment", "paid", "ready", "Pending Pickup", "Ready for Pickup"].includes(o.status)
    )?.length || 0;

  const navLinkClass = ({ isActive }) =>
    `min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors inline-flex items-center ${
      isActive
        ? "bg-slate-100 text-[#1B2A47]"
        : "text-slate-600 hover:text-[#1B2A47] hover:bg-slate-50"
    }`;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          {/* Logo & Campus Tag */}
          <Link to="/" className="flex items-center gap-2.5 group min-h-[44px]">
            <img
              src="/logo-96.webp"
              alt="UNIMANDI Logo"
              width="40"
              height="40"
              decoding="async"
              className="w-10 h-10 object-contain rounded-xl shadow-xs border border-slate-200/80 bg-white p-0.5 group-hover:scale-105 transition-transform"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-heading font-black text-xl text-[#1B2A47] tracking-tight">
                  UNI<span className="text-[#FF8A2A]">MANDI</span>
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#FF8A2A]/15 text-[#C25A0A]">
                  Campus
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block font-medium">
                Buy • Sell • Rent • Connect
              </p>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              Feed
            </NavLink>
            <NavLink to="/browse" className={navLinkClass}>
              Browse All
            </NavLink>
            <NavLink
              to="/store"
              className={({ isActive }) =>
                `min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  isActive
                    ? "bg-[#1B2A47] text-white shadow-xs"
                    : "text-slate-600 hover:text-[#1B2A47] hover:bg-slate-100"
                }`
              }
            >
              <Store className="w-4 h-4 text-[#FF8A2A]" />
              <span>UniMandi Store</span>
              {isStoreManager ? (
                <span className="text-[10px] bg-[#FF8A2A] text-white px-1.5 py-0.5 rounded-full font-bold">
                  {pendingOrdersCount} Queue
                </span>
              ) : (
                <span className="text-[9px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider">
                  Pickup Pass
                </span>
              )}
            </NavLink>
            <NavLink to="/saved" className={navLinkClass}>
              <Heart
                className={`w-3.5 h-3.5 mr-1.5 ${
                  wishlist.length > 0 ? "fill-[#FF8A2A] text-[#FF8A2A]" : ""
                }`}
              />
              <span>Saved ({wishlist.length})</span>
            </NavLink>
            <NavLink to="/mylistings" className={navLinkClass}>
              My Listings
            </NavLink>
            <NavLink to="/orders" className={navLinkClass}>
              Orders
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={navLinkClass}>
                Admin
              </NavLink>
            )}
          </nav>

          {/* Right Action Items */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenPostModal}
              className="btn-primary text-xs sm:text-sm px-3.5 shadow-sm"
              title="Post an Item"
            >
              <PlusCircle className="w-4 h-4 text-white" />
              <span className="hidden sm:inline">Post an Item</span>
            </button>

            <button
              type="button"
              onClick={onOpenChatDrawer}
              className="relative min-w-[44px] min-h-[44px] p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#1B2A47] transition-colors border border-slate-200 flex items-center justify-center"
              aria-label="Open Campus Chats"
              title="Campus Chats"
            >
              <MessageSquare className="w-5 h-5" />
              {totalUnreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#FF8A2A] text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
                </span>
              )}
            </button>

            {currentUser && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowPersonaMenu((v) => !v)}
                  aria-expanded={showPersonaMenu}
                  aria-label="Open profile menu"
                  className="min-h-[44px] flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-left transition-all"
                >
                  <img
                    src={currentUser.avatar}
                    alt={currentUser.name || "Student avatar"}
                    className="w-7 h-7 rounded-lg object-cover ring-1 ring-slate-300"
                  />
                  <div className="hidden lg:block text-left leading-tight">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold text-[#1B2A47]">
                        {currentUser.name}
                      </span>
                      {currentUser.isVerified && (
                        <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] fill-emerald-50" />
                      )}
                    </div>
                    <span className="text-[10px] text-slate-500 font-medium">
                      {(currentUser.branch || "Campus").split(" ")[0]} • {currentUser.year || "Student"}
                    </span>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden sm:block" />
                </button>

                {showPersonaMenu && (
                  <div
                    className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-modal border border-slate-200 p-2 z-50 animate-reveal-up"
                    onClick={() => setShowPersonaMenu(false)}
                  >
                    {registeredUsers.length > 0 && (
                      <div className="space-y-1 max-h-52 overflow-y-auto pr-1 pb-2 border-b border-slate-100 mb-1.5">
                        {registeredUsers.map((user) => (
                          <button
                            key={user.id}
                            type="button"
                            onClick={() => switchUser?.(user.id)}
                            className="w-full flex items-center gap-2.5 p-2 rounded-xl text-left hover:bg-slate-50"
                          >
                            <img
                              src={user.avatar}
                              alt={user.name}
                              className="w-8 h-8 rounded-lg object-cover ring-1 ring-slate-200"
                            />
                            <span className="text-xs font-bold text-[#1B2A47] truncate">
                              {user.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => onOpenProfileView()}
                        className="w-full min-h-[44px] text-left px-3 py-2 text-xs font-semibold text-[#1B2A47] hover:bg-slate-100 rounded-xl transition-colors flex items-center gap-2"
                      >
                        <User className="w-4 h-4 text-[#FF8A2A]" />
                        <span>View Profile &amp; Verification</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigate("/orders")}
                        className="w-full min-h-[44px] text-left px-3 py-2 text-xs font-semibold text-[#1B2A47] hover:bg-slate-100 rounded-xl transition-colors flex items-center gap-2"
                      >
                        <ShoppingBag className="w-4 h-4 text-[#1B2A47]" />
                        <span>My Store Orders</span>
                      </button>

                      {!isStoreManager && (
                        <button
                          type="button"
                          onClick={() => navigate("/store-login")}
                          className="w-full min-h-[44px] text-left px-3 py-2 text-xs font-semibold text-[#1B2A47] hover:bg-slate-100 rounded-xl transition-colors flex items-center gap-2"
                        >
                          <Store className="w-4 h-4 text-[#FF8A2A]" />
                          <span>SAC Store Operator Login</span>
                        </button>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => navigate("/admin")}
                          className="w-full min-h-[44px] text-left px-3 py-2 text-xs font-semibold text-[#1B2A47] hover:bg-slate-100 rounded-xl transition-colors flex items-center gap-2"
                        >
                          <ShieldCheck className="w-4 h-4 text-[#FF8A2A]" />
                          <span>Admin Moderation Panel</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => logout()}
                        className="w-full min-h-[44px] text-left px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors flex items-center gap-2"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Log Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
