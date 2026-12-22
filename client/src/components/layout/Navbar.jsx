import React, { useState, useEffect, useRef } from "react";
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
  ListChecks,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useListings } from "../../context/ListingsContext";
import { useStore } from "../../context/StoreContext";
import { Avatar, Button } from "../ui";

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
  const menuRef = useRef(null);

  const isStoreManager =
    currentUser?.role === "merchant" || currentUser?.id === "user_kampus_store";
  const isAdmin = currentUser?.role === "admin";
  const pendingOrdersCount =
    orders?.filter((o) =>
      ["pending_payment", "paid", "ready", "Pending Pickup", "Ready for Pickup"].includes(o.status)
    )?.length || 0;

  useEffect(() => {
    if (!showPersonaMenu) return undefined;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setShowPersonaMenu(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setShowPersonaMenu(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showPersonaMenu]);

  const navLinkClass = ({ isActive }) =>
    `min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
      isActive
        ? "bg-slate-100 text-brand-navy"
        : "text-slate-600 hover:text-brand-navy hover:bg-slate-50"
    }`;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2.5 group min-h-[44px] shrink-0">
            <img
              src="/logo-96.webp"
              alt="UNIMANDI Logo"
              width="36"
              height="36"
              decoding="async"
              className="w-9 h-9 object-contain rounded-xl border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div className="leading-tight">
              <span className="font-heading font-extrabold text-lg sm:text-xl text-brand-navy tracking-tight whitespace-nowrap block">
                UNI<span className="text-brand-orange">MANDI</span>
              </span>
              <span className="hidden xl:block text-xs text-slate-500 font-medium">
                Campus Marketplace
              </span>
            </div>
          </Link>

          {/* Grouped Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              Feed
            </NavLink>
            <NavLink to="/browse" className={navLinkClass}>
              Browse
            </NavLink>
            <NavLink
              to="/store"
              className={({ isActive }) =>
                `min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  isActive
                    ? "bg-brand-navy text-white shadow-sm"
                    : "text-slate-600 hover:text-brand-navy hover:bg-slate-50"
                }`
              }
            >
              <Store className="w-4 h-4 text-brand-orange shrink-0" />
              <span>SAC Store</span>
              {isStoreManager && pendingOrdersCount > 0 && (
                <span className="text-xs bg-brand-orange text-white px-2 py-0.5 rounded-full font-bold">
                  {pendingOrdersCount}
                </span>
              )}
            </NavLink>
            <NavLink to="/orders" className={navLinkClass}>
              Orders
            </NavLink>
          </nav>

          {/* Right Action Items */}
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenPostModal}
              className="hidden md:inline-flex text-sm px-4 whitespace-nowrap"
              title="Post an Item"
            >
              <PlusCircle className="w-4 h-4 text-white" />
              <span>Post Item</span>
            </Button>

            <Button
              variant="secondary"
              size="icon"
              onClick={onOpenChatDrawer}
              className="relative bg-slate-100 hover:bg-slate-200 border-slate-200 shadow-none"
              aria-label="Open Campus Chats"
              title="Campus Chats"
            >
              <MessageSquare className="w-5 h-5" />
              {totalUnreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 bg-brand-orange text-white text-xs font-bold rounded-full flex items-center justify-center ring-2 ring-white">
                  {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
                </span>
              )}
            </Button>

            {currentUser && (
              <div className="relative" ref={menuRef}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowPersonaMenu((v) => !v)}
                  aria-expanded={showPersonaMenu}
                  aria-haspopup="menu"
                  aria-label="Open profile menu"
                  className="gap-2 pl-1.5 pr-2.5 py-1 bg-slate-100 hover:bg-slate-200 border-slate-200 shadow-none text-left"
                >
                  <Avatar
                    src={currentUser.avatar}
                    name={currentUser.name}
                    size="sm"
                  />
                  <span className="hidden lg:inline text-xs font-bold text-brand-navy truncate max-w-[110px]">
                    {currentUser.name}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden sm:block shrink-0" />
                </Button>

                {showPersonaMenu && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-modal border border-slate-200 p-2 z-50 animate-reveal-up"
                    onClick={() => setShowPersonaMenu(false)}
                  >
                    <div className="px-3 py-2 border-b border-slate-100 mb-1.5 text-left">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-brand-navy truncate">
                          {currentUser.name}
                        </span>
                        {currentUser.isVerified && (
                          <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {(currentUser.branch || "Campus").split(" ")[0]} • {currentUser.year || "Student"}
                      </p>
                    </div>

                    {registeredUsers.length > 0 && (
                      <div className="space-y-1 max-h-52 overflow-y-auto pr-1 pb-2 border-b border-slate-100 mb-1.5">
                        {registeredUsers.map((user) => (
                          <Button
                            key={user.id}
                            variant="ghost"
                            size="sm"
                            onClick={() => switchUser?.(user.id)}
                            className="w-full justify-start gap-2.5 p-2 text-left hover:bg-slate-50"
                          >
                            <Avatar src={user.avatar} name={user.name} size="sm" />
                            <span className="text-xs font-bold text-brand-navy truncate">
                              {user.name}
                            </span>
                          </Button>
                        ))}
                      </div>
                    )}

                    <div className="space-y-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenProfileView()}
                        className="w-full justify-start text-left px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-100"
                      >
                        <User className="w-4 h-4 text-brand-orange" />
                        <span>Profile &amp; Verification</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate("/saved")}
                        className="w-full justify-start text-left px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-100"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            wishlist.length > 0 ? "fill-brand-orange text-brand-orange" : "text-slate-500"
                          }`}
                        />
                        <span>Saved Wishlist ({wishlist.length})</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate("/mylistings")}
                        className="w-full justify-start text-left px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-100"
                      >
                        <ListChecks className="w-4 h-4 text-slate-500" />
                        <span>My Listings</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate("/orders")}
                        className="w-full justify-start text-left px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-100"
                      >
                        <ShoppingBag className="w-4 h-4 text-slate-500" />
                        <span>Store Orders</span>
                      </Button>

                      {!isStoreManager && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate("/store-login")}
                          className="w-full justify-start text-left px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-100"
                        >
                          <Store className="w-4 h-4 text-brand-orange" />
                          <span>SAC Store Operator Login</span>
                        </Button>
                      )}

                      {isAdmin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate("/admin")}
                          className="w-full justify-start text-left px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-100"
                        >
                          <ShieldCheck className="w-4 h-4 text-brand-orange" />
                          <span>Admin Moderation Panel</span>
                        </Button>
                      )}

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => logout()}
                        className="w-full justify-start text-left px-3 py-2 text-xs font-semibold text-danger-dark hover:bg-danger-light"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Log Out</span>
                      </Button>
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
