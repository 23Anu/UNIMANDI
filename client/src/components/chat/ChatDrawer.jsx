import React, { useState, useEffect } from "react";
import {
  X,
  MessageSquare,
  ShieldCheck,
  PackageOpen,
  Search,
  Bell,
} from "lucide-react";
import { useChat } from "../../context/ChatContext";
import { pushApi } from "../../services/api";
import { MessageThread } from "./MessageThread";
import { Button } from "../ui";

const DEFAULT_AVATAR = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80";
const PUSH_DISMISSED_KEY = "unimandi_push_dismissed_v1";

const urlBase64ToUint8Array = (base64String) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
};

export const ChatDrawer = ({ isOpen, onClose, onOpenRatingModal }) => {
  const { chats, activeChatId, setActiveChatId, activeChat, totalUnreadCount } = useChat();
  const [searchQuery, setSearchQuery] = useState("");
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState("");
  const [pushBusy, setPushBusy] = useState(false);

  // Check if Web Push opt-in banner should be shown
  useEffect(() => {
    if (!isOpen) return;
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      return;
    }
    if (Notification.permission !== "default") return;
    try {
      if (localStorage.getItem(PUSH_DISMISSED_KEY) === "1") return;
    } catch {
      /* ignore storage access errors */
    }

    let cancelled = false;
    pushApi
      .getVapidKey()
      .then((res) => {
        if (!cancelled && res?.enabled && res?.publicKey) {
          setVapidPublicKey(res.publicKey);
          setShowPushPrompt(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleEnablePush = async () => {
    if (!vapidPublicKey) return;
    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setShowPushPrompt(false);
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }
      await pushApi.subscribe(subscription.toJSON());
      setShowPushPrompt(false);
    } catch (err) {
      console.warn("Push subscription skipped:", err.message);
    } finally {
      setPushBusy(false);
    }
  };

  const handleDismissPush = () => {
    try {
      localStorage.setItem(PUSH_DISMISSED_KEY, "1");
    } catch {
      /* ignore storage access errors */
    }
    setShowPushPrompt(false);
  };

  // If chat modal is open and activeChatId is null, automatically select the first conversation
  useEffect(() => {
    if (isOpen && !activeChatId && chats.length > 0) {
      setActiveChatId(chats[0].id);
    }
  }, [isOpen, activeChatId, chats, setActiveChatId]);

  // Escape key closes chat drawer
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredChats = chats.filter((chat) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const peerName = chat.otherUser?.name?.toLowerCase() || "";
    const itemTitle = chat.listing?.title?.toLowerCase() || "";
    return peerName.includes(q) || itemTitle.includes(q);
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Campus Deals and Chat Hub"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-brand-navy/65 backdrop-blur-md animate-reveal-up"
    >
      {/* Backdrop click to close */}
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      {/* Main Centered Chat Window */}
      <div className="relative w-full max-w-5xl h-[92vh] sm:h-[86vh] max-h-[840px] bg-white rounded-3xl shadow-modal border border-slate-200 z-10 flex flex-col overflow-hidden text-left">
        
        {/* Top Header Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-navy text-brand-orange flex items-center justify-center font-bold shadow-sm">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-heading font-bold text-base sm:text-lg text-brand-navy">
                  Campus Deals &amp; Chat
                </h2>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-brand-navy border border-slate-200">
                  {chats.length}{totalUnreadCount > 0 ? ` · ${totalUnreadCount} unread` : ""}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                Direct buyer-seller price negotiations and campus handovers
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close chat hub"
            className="text-slate-500 hover:text-brand-navy border border-transparent hover:border-slate-200"
            title="Close Chat"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Optional Web Push Opt-In Banner */}
        {showPushPrompt && (
          <div className="px-4 sm:px-6 py-2 bg-orange-50/90 border-b border-orange-200/80 flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2 text-brand-navy">
              <Bell className="w-4 h-4 text-brand-orange shrink-0" />
              <span className="font-medium">
                Get instant browser notifications for new campus messages &amp; offers?
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="primary"
                size="sm"
                isLoading={pushBusy}
                onClick={handleEnablePush}
                className="font-bold"
              >
                {pushBusy ? "Enabling..." : "Enable Alerts"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDismissPush}
                className="px-2 text-slate-500 hover:text-brand-navy font-medium"
              >
                Not now
              </Button>
            </div>
          </div>
        )}

        {/* Content Body: Fixed 2-Column Layout */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          
          {/* Left Column: Conversations List */}
          <div
            className={`w-full md:w-80 lg:w-88 border-r border-slate-200 overflow-y-auto bg-slate-50/80 shrink-0 flex flex-col ${
              activeChat ? "hidden md:flex" : "flex"
            }`}
          >
            {/* Search Box */}
            <div className="p-3 border-b border-slate-200 bg-white sticky top-0 z-10">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search students or items"
                  placeholder="Search students or items..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-100/90 border border-slate-200 rounded-xl text-xs text-brand-navy placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-orange/30"
                />
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredChats.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  <PackageOpen className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                  <p className="font-bold text-brand-navy">No conversations yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Click &ldquo;Chat with Seller&rdquo; or &ldquo;Make an Offer&rdquo; on any listing to start negotiating.
                  </p>
                </div>
              ) : (
                filteredChats.map((chat) => {
                  const isSelected = chat.id === activeChatId;
                  const messagesArr = chat.messages || [];
                  const lastMsg = messagesArr[messagesArr.length - 1];
                  const hasAcceptedOffer = chat.activeOffer?.status === "accepted" && chat.activeOffer?.amount != null;
                  const hasPendingOffer = chat.activeOffer?.status === "pending" && chat.activeOffer?.amount != null;

                  return (
                    <Button
                      key={chat.id}
                      variant="ghost"
                      onClick={() => setActiveChatId(chat.id)}
                      className={`w-full min-h-[44px] p-3.5 rounded-none flex items-start justify-start gap-3 transition-all text-left relative font-normal ${
                        isSelected
                          ? "bg-white border-l-4 border-brand-orange shadow-sm hover:bg-white"
                          : "hover:bg-slate-100/80"
                      }`}
                    >
                      {/* Avatar with Online Dot */}
                      <div className="relative shrink-0">
                        <img
                          src={chat.otherUser?.avatar || DEFAULT_AVATAR}
                          alt={chat.otherUser?.name || "Student"}
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src = DEFAULT_AVATAR;
                          }}
                          className="w-11 h-11 rounded-card object-cover ring-1 ring-slate-200 shadow-sm"
                        />
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-success rounded-full ring-2 ring-white" />
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-brand-navy truncate flex items-center gap-1">
                            {chat.otherUser?.name || "Campus Peer"}
                            {chat.otherUser?.isVerified && (
                              <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
                            )}
                          </span>
                          <span className="text-xs text-slate-400 shrink-0 font-medium">
                            {lastMsg?.timestamp ? new Date(lastMsg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ""}
                          </span>
                        </div>

                        {/* Item snippet */}
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {chat.listing?.title || "Campus Item"}
                          </span>
                        </div>

                        {/* Last message / offer status / unread badge */}
                        <div className="flex items-center justify-between gap-1 mt-1">
                          <p className={`text-xs truncate max-w-[155px] ${chat.unreadCount > 0 ? "font-bold text-brand-navy" : "font-normal text-slate-500"}`}>
                            {lastMsg ? lastMsg.text : "No messages yet"}
                          </p>

                          <div className="flex items-center gap-1 shrink-0">
                            {chat.unreadCount > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand-orange text-white text-xs font-bold flex items-center justify-center">
                                {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                              </span>
                            )}

                            {hasAcceptedOffer && (
                              <span className="text-xs font-semibold text-success-dark bg-success-light px-1.5 py-0.5 rounded border border-success-border shrink-0">
                                ₹{chat.activeOffer?.amount} Agreed
                              </span>
                            )}

                            {hasPendingOffer && !hasAcceptedOffer && (
                              <span className="text-xs font-semibold text-warning-dark bg-warning-light px-1.5 py-0.5 rounded border border-warning-border shrink-0">
                                Offer ₹{chat.activeOffer?.amount}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </Button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Active Conversation & Negotiation Canvas */}
          <div
            className={`flex-1 min-w-0 flex flex-col h-full bg-slate-50 ${
              !activeChat ? "hidden md:flex items-center justify-center" : "flex"
            }`}
          >
            {activeChat ? (
              <MessageThread
                chat={activeChat}
                onBack={() => setActiveChatId(null)}
                onOpenRatingModal={onOpenRatingModal}
              />
            ) : (
              <div className="text-center p-8 text-slate-500 text-xs">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
                  <MessageSquare className="w-7 h-7" />
                </div>
                <p className="font-bold text-base text-brand-navy">Select a conversation</p>
                <p className="text-slate-400 mt-1 max-w-xs mx-auto">
                  Pick a campus negotiation from the list on the left to chat, agree on prices, and hand over items.
                </p>
              </div>
            )}
          </div>

        </div>

      </div>
    </div>
  );
};



