import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./AuthContext";
import { useListings } from "./ListingsContext";
import { initialUsers } from "../data/seedListings";
import { chatApi, dealApi } from "../services/api";
import { connectSocket, getSocket, joinChatRoom } from "../services/socket";
import { trackOncePerUser } from "../utils/analytics";

const ChatContext = createContext();
const OUTBOX_STORAGE_KEY = "unimandi_chat_outbox_v1";

const SEED_CHATS = [
  {
    id: "chat_201",
    listingId: "item_101",
    buyerId: "user_3",
    sellerId: "user_1",
    activeOffer: {
      amount: 50,
      offeredBy: "user_3",
      status: "accepted",
      counterAmount: null,
    },
    dealConfirmation: {
      buyerConfirmed: true,
      sellerConfirmed: false,
      completedAt: null,
    },
    messages: [
      {
        id: "msg_1",
        senderId: "user_3",
        text: "Hi Aarav, is the OS book with notes still available?",
        timestamp: "2026-09-08T10:10:00Z",
      },
      {
        id: "msg_offer_1",
        senderId: "user_3",
        type: "offer",
        offerAmount: 50,
        text: "🤝 Made an offer of ₹50/week (Listed: ₹60)",
        timestamp: "2026-09-08T10:12:00Z",
      },
      {
        id: "msg_2",
        senderId: "user_1",
        text: "Yes Rohan, offer accepted! You can pick it up from Hostel 4 tonight.",
        timestamp: "2026-09-08T10:15:00Z",
      },
      {
        id: "msg_3",
        senderId: "user_3",
        text: "Great! Can we meet near the Nescafe stall at 6 PM?",
        timestamp: "2026-09-08T10:18:00Z",
      },
    ],
    updatedAt: "2026-09-08T10:18:00Z",
  },
  {
    id: "chat_202",
    listingId: "item_102",
    buyerId: "user_1",
    sellerId: "user_2",
    activeOffer: {
      amount: 1600,
      offeredBy: "user_1",
      status: "pending",
      counterAmount: null,
    },
    dealConfirmation: {
      buyerConfirmed: false,
      sellerConfirmed: false,
      completedAt: null,
    },
    messages: [
      {
        id: "msg_201",
        senderId: "user_1",
        text: "Hi Priya! Is the TI-84 Graphic Calculator available for inspection?",
        timestamp: "2026-09-08T11:00:00Z",
      },
      {
        id: "msg_202",
        senderId: "user_2",
        text: "Hey Aarav! Yes, it is in great condition with fresh batteries. You can test it at Girls Hostel B or SAC.",
        timestamp: "2026-09-08T11:05:00Z",
      },
      {
        id: "msg_offer_202",
        senderId: "user_1",
        type: "offer",
        offerAmount: 1600,
        text: "🤝 Made an offer of ₹1,600 (Listed: ₹1,800)",
        timestamp: "2026-09-08T11:10:00Z",
      },
    ],
    updatedAt: "2026-09-08T11:10:00Z",
  }
];

const mergeIncomingChatMessage = (existingChats, chatId, message, chatPayload) => {
  const nextChats = [...existingChats];
  const index = nextChats.findIndex((c) => c.id === chatId);

  if (index === -1) {
    return chatPayload ? [chatPayload, ...nextChats] : nextChats;
  }

  const current = nextChats[index] || {};
  const currentMessages = Array.isArray(current.messages) ? current.messages : [];
  const existingIdx = currentMessages.findIndex(
    (m) =>
      (message?.id && m.id === message.id) ||
      (m.senderId === message?.senderId &&
        m.text === message?.text &&
        Math.abs(new Date(m.timestamp || 0).getTime() - new Date(message?.timestamp || 0).getTime()) < 4000)
  );

  let nextMessages;
  if (existingIdx !== -1) {
    nextMessages = [...currentMessages];
    nextMessages[existingIdx] = { ...currentMessages[existingIdx], ...message };
  } else {
    nextMessages = message ? [...currentMessages, message] : currentMessages;
  }

  const mergedChat = {
    ...current,
    ...(chatPayload || {}),
    messages: nextMessages,
    updatedAt: message?.timestamp || current.updatedAt || new Date().toISOString(),
  };

  nextChats.splice(index, 1, mergedChat);
  return nextChats;
};

const mergeMissedMessagesIntoChats = (existingChats, chatId, incomingMessages = [], chatPayload = null) => {
  const nextChats = [...existingChats];
  const index = nextChats.findIndex((c) => c.id === chatId);
  if (index === -1) {
    return chatPayload ? [{ ...chatPayload, messages: incomingMessages }, ...nextChats] : nextChats;
  }

  const current = nextChats[index] || {};
  const byId = new Map();
  for (const m of current.messages || []) {
    if (m?.id) byId.set(m.id, m);
  }
  for (const m of incomingMessages || []) {
    if (m?.id) {
      byId.set(m.id, { ...(byId.get(m.id) || {}), ...m });
    }
  }
  const mergedMessages = Array.from(byId.values()).sort(
    (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
  );

  nextChats.splice(index, 1, {
    ...current,
    ...(chatPayload || {}),
    messages: mergedMessages,
  });
  return nextChats;
};

export const ChatProvider = ({ children }) => {
  const { currentUser, registeredUsers } = useAuth();
  const { listings, updateListingStatus } = useListings();
  const queryClient = useQueryClient();

  const [chats, setChats] = useState(() => {
    try {
      const saved = localStorage.getItem("rentify_chats_v4");
      return saved ? JSON.parse(saved) : SEED_CHATS;
    } catch {
      return SEED_CHATS;
    }
  });

  const chatsQuery = useQuery({
    queryKey: ["chats", currentUser?.id],
    queryFn: () => chatApi.getUserChats(),
    enabled: Boolean(currentUser),
    staleTime: 15_000,
  });

  useEffect(() => {
    if (chatsQuery.data?.chats) {
      setChats(chatsQuery.data.chats);
    }
  }, [chatsQuery.data]);

  const [pendingOutbox, setPendingOutbox] = useState(() => {
    try {
      const saved = localStorage.getItem(OUTBOX_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activeChatId, setActiveChatId] = useState("chat_201");
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [dealRatingPrompt, setDealRatingPrompt] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const [remoteTypingUser, setRemoteTypingUser] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return "disconnected";
    return getSocket().connected ? "connected" : "reconnecting";
  });
  const [chatError, setChatError] = useState(null);

  const activeChatIdRef = useRef(activeChatId);
  const isChatOpenRef = useRef(isChatOpen);
  const chatsRef = useRef(chats);
  const outboxRef = useRef(pendingOutbox);
  const flushingRef = useRef(false);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    isChatOpenRef.current = isChatOpen;
  }, [isChatOpen]);

  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  useEffect(() => {
    outboxRef.current = pendingOutbox;
    try {
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(pendingOutbox));
    } catch {
      /* ignore storage quota errors */
    }
  }, [pendingOutbox]);

  // Refetch live chats via TanStack Query
  const fetchLiveChats = useCallback(async () => {
    if (!currentUser) return [];
    try {
      const result = await queryClient.fetchQuery({
        queryKey: ["chats", currentUser.id],
        queryFn: () => chatApi.getUserChats(),
        staleTime: 0,
      });
      if (result?.chats) {
        setChats(result.chats);
        return result.chats;
      }
    } catch (err) {
      console.warn("Could not fetch remote chats, using local cache:", err.message);
    }
    return chatsRef.current;
  }, [currentUser, queryClient]);

  const syncMissedMessages = useCallback(
    async (chatList = chatsRef.current) => {
      if (!currentUser || !Array.isArray(chatList) || chatList.length === 0) return;
      const targets = chatList.filter(
        (c) => c.buyerId === currentUser.id || c.sellerId === currentUser.id
      );

      await Promise.allSettled(
        targets.map(async (chat) => {
          const msgs = Array.isArray(chat.messages) ? chat.messages : [];
          const lastSyncedMsg = [...msgs]
            .reverse()
            .find((m) => m?.timestamp && m.status !== "sending");
          const since = lastSyncedMsg?.timestamp;
          if (!since) return;
          const res = await chatApi.getMessages(chat.id, { since, limit: 100 });
          if (res?.messages?.length > 0 || res?.chat) {
            setChats((prev) =>
              mergeMissedMessagesIntoChats(prev, chat.id, res.messages || [], res.chat || null)
            );
          }
        })
      );
    },
    [currentUser]
  );

  const flushOutbox = useCallback(async () => {
    if (!currentUser || flushingRef.current || outboxRef.current.length === 0) return;
    flushingRef.current = true;
    try {
      const queue = [...outboxRef.current];
      for (const item of queue) {
        try {
          const res = await chatApi.sendMessage(item.chatId, {
            id: item.id,
            text: item.text,
            type: item.type || "text",
          });
          setPendingOutbox((prev) => prev.filter((q) => q.id !== item.id));
          if (res?.message) {
            setChats((prev) =>
              mergeIncomingChatMessage(prev, item.chatId, res.message, res.chat || null)
            );
          }
        } catch (err) {
          if (err?.status >= 400 && err?.status < 500) {
            setPendingOutbox((prev) => prev.filter((q) => q.id !== item.id));
            setChats((prev) =>
              prev.map((c) =>
                c.id === item.chatId
                  ? { ...c, messages: (c.messages || []).filter((m) => m.id !== item.id) }
                  : c
              )
            );
            setChatError(err.message || "Queued message was rejected by moderation.");
          } else {
            break;
          }
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [currentUser]);

  useEffect(() => {
    fetchLiveChats();
  }, [fetchLiveChats]);

  // Socket connection lifecycle, reconnect catch-up, and browser online/offline listeners
  useEffect(() => {
    if (!currentUser) {
      setConnectionStatus("disconnected");
      return undefined;
    }

    const socket = connectSocket();

    const handleConnect = async () => {
      setConnectionStatus("connected");
      if (activeChatIdRef.current) {
        joinChatRoom(activeChatIdRef.current);
      }
      await flushOutbox();
      const latestChats = await fetchLiveChats();
      await syncMissedMessages(latestChats);
    };

    const handleDisconnect = () => {
      setConnectionStatus(
        typeof navigator !== "undefined" && !navigator.onLine ? "disconnected" : "reconnecting"
      );
    };

    const handleReconnectAttempt = () => {
      setConnectionStatus("reconnecting");
    };

    const handleOnline = () => {
      setConnectionStatus(socket.connected ? "connected" : "reconnecting");
      if (!socket.connected) {
        socket.connect();
      } else {
        void handleConnect();
      }
    };

    const handleOffline = () => {
      setConnectionStatus("disconnected");
    };

    if (socket.connected) {
      setConnectionStatus("connected");
    }

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleDisconnect);
    socket.io?.on("reconnect_attempt", handleReconnectAttempt);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleDisconnect);
      socket.io?.off("reconnect_attempt", handleReconnectAttempt);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [currentUser?.id, fetchLiveChats, flushOutbox, syncMissedMessages]);

  // Socket.io Real-time event listeners
  useEffect(() => {
    const socket = getSocket();

    // 1. Live Message Listener with strict deduplication
    const handleNewMessage = ({ chatId, message, chat: updatedChat }) => {
      setChats((prev) => mergeIncomingChatMessage(prev, chatId, message, updatedChat));
      if (
        currentUser &&
        isChatOpenRef.current &&
        activeChatIdRef.current === chatId &&
        message?.senderId !== currentUser.id
      ) {
        if (socket.connected) socket.emit("mark_read", { chatId });
        chatApi.markRead(chatId).catch(() => {});
      }
    };

    // 2. Live Offer Listener
    const handleOfferUpdated = ({ chatId, activeOffer, message, chat: updatedChat, finalAmount }) => {
      setChats((prev) => {
        const nextChats = [...prev];
        const index = nextChats.findIndex((c) => c.id === chatId);
        if (index === -1) {
          return updatedChat ? [updatedChat, ...nextChats] : nextChats;
        }

        const currentChat = nextChats[index];
        const currentMessages = Array.isArray(currentChat.messages) ? currentChat.messages : [];
        const merged = {
          ...currentChat,
          ...(updatedChat || {}),
          activeOffer: activeOffer !== undefined ? activeOffer : currentChat.activeOffer,
          finalAmount: finalAmount !== undefined ? finalAmount : currentChat.finalAmount,
          messages:
            message && !currentMessages.some((m) => m.id === message.id)
              ? [...currentMessages, message]
              : currentMessages,
          updatedAt: new Date().toISOString(),
        };

        nextChats.splice(index, 1, merged);
        return nextChats;
      });
    };

    // 3. Live Deal Status Listener
    const handleDealStatusUpdated = ({
      chatId,
      dealConfirmation,
      isBothConfirmed,
      listingStatus,
      listing,
      finalAmount,
    }) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                dealConfirmation,
                finalAmount: finalAmount || c.finalAmount,
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );

      if (listing) {
        updateListingStatus(listing.id, listingStatus);
      }

      if (isBothConfirmed && currentUser) {
        const chat = chatsRef.current.find((c) => c.id === chatId);
        if (chat) {
          const isBuyer = chat.buyerId === currentUser.id;
          const otherUserId = isBuyer ? chat.sellerId : chat.buyerId;
          const otherUser = (registeredUsers || initialUsers).find((u) => u.id === otherUserId);

          setDealRatingPrompt({
            listingId: chat.listingId,
            targetUserId: otherUserId,
            targetUserName: otherUser?.name || "Campus Peer",
            chatId: chat.id,
          });
        }
      }
    };

    // 4. Read Receipt Listener
    const handleMessagesRead = ({ chatId, readerId, readAt }) => {
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== chatId) return c;
          const updatedMessages = (c.messages || []).map((m) => {
            if (m.senderId !== readerId && m.senderId !== "system") {
              return { ...m, status: "read", readAt: m.readAt || readAt };
            }
            return m;
          });
          return {
            ...c,
            messages: updatedMessages,
            unreadCount: readerId === currentUser?.id ? 0 : c.unreadCount,
          };
        })
      );
    };

    // 5. Live Typing & Error Listeners
    const handleUserTyping = ({ chatId, userName }) => {
      if (chatId === activeChatId) {
        setRemoteTypingUser(userName);
      }
    };

    const handleUserStopTyping = ({ chatId }) => {
      if (chatId === activeChatId) {
        setRemoteTypingUser(null);
      }
    };

    const handleSocketError = (errPayload) => {
      if (errPayload?.message) {
        setChatError(errPayload.message);
      }
    };

    socket.on("new_message", handleNewMessage);
    socket.on("offer_updated", handleOfferUpdated);
    socket.on("deal_status_updated", handleDealStatusUpdated);
    socket.on("messages_read", handleMessagesRead);
    socket.on("user_typing", handleUserTyping);
    socket.on("user_stop_typing", handleUserStopTyping);
    socket.on("error", handleSocketError);

    return () => {
      socket.off("new_message", handleNewMessage);
      socket.off("offer_updated", handleOfferUpdated);
      socket.off("deal_status_updated", handleDealStatusUpdated);
      socket.off("messages_read", handleMessagesRead);
      socket.off("user_typing", handleUserTyping);
      socket.off("user_stop_typing", handleUserStopTyping);
      socket.off("error", handleSocketError);
    };
  }, [activeChatId, currentUser, registeredUsers, updateListingStatus]);

  // Join socket room when activeChatId changes, and mark active chat as read when drawer opens
  useEffect(() => {
    if (activeChatId) {
      joinChatRoom(activeChatId);
    }
  }, [activeChatId]);

  useEffect(() => {
    if (!currentUser || !isChatOpen || !activeChatId) return;
    const socket = getSocket();
    if (socket.connected) {
      socket.emit("mark_read", { chatId: activeChatId });
    }
    chatApi.markRead(activeChatId).catch(() => {});
    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== activeChatId) return c;
        const now = new Date().toISOString();
        return {
          ...c,
          unreadCount: 0,
          messages: (c.messages || []).map((m) =>
            m.senderId !== currentUser.id && m.senderId !== "system" && m.status !== "read"
              ? { ...m, status: "read", readAt: m.readAt || now }
              : m
          ),
        };
      })
    );
  }, [currentUser?.id, isChatOpen, activeChatId]);

  useEffect(() => {
    try {
      localStorage.setItem("rentify_chats_v4", JSON.stringify(chats));
    } catch {
      /* ignore storage quota errors */
    }
  }, [chats]);

  const allKnownUsers = registeredUsers && registeredUsers.length > 0 ? registeredUsers : initialUsers;

  // Filter chats relevant to current user
  const userChats = currentUser
    ? chats
        .filter((c) => c.buyerId === currentUser.id || c.sellerId === currentUser.id)
        .map((c) => {
          const otherUserId = c.buyerId === currentUser.id ? c.sellerId : c.buyerId;
          const otherUser = allKnownUsers.find((u) => u.id === otherUserId) || {
            id: otherUserId,
            name: "Campus Student",
            avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
            branch: "Engineering",
            isVerified: true,
            trustScore: 4.8,
          };
          const listing = listings.find((l) => l.id === c.listingId) || {
            id: c.listingId,
            title: "Campus Listing",
            price: 500,
            type: "Sell",
            images: ["https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80"],
          };
          const msgs = Array.isArray(c.messages) ? c.messages : [];
          const computedUnread =
            isChatOpen && c.id === activeChatId
              ? 0
              : typeof c.unreadCount === "number"
              ? c.unreadCount
              : msgs.filter(
                  (m) =>
                    m.senderId !== currentUser.id &&
                    m.senderId !== "system" &&
                    m.status !== "read" &&
                    !m.readAt
                ).length;

          return {
            ...c,
            otherUser,
            listing,
            unreadCount: computedUnread,
            lastMessage: msgs[msgs.length - 1] || null,
          };
        })
    : [];

  const totalUnreadCount = userChats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  const activeChat = userChats.find((c) => c.id === activeChatId) || userChats[0] || null;

  // Start chat with seller
  const startChat = async (listingId, initialMessage = null) => {
    if (!currentUser) return null;

    // Immediately open chat modal so UI reacts instantly
    setIsChatOpen(true);

    try {
      const res = await chatApi.startOrGetChat(listingId);
      const chat = res.chat;

      setChats((prev) => {
        const exists = prev.some((c) => c.id === chat.id);
        if (exists) {
          return prev.map((c) => (c.id === chat.id ? { ...c, ...chat } : c));
        }
        return [chat, ...prev];
      });

      setActiveChatId(chat.id);
      setIsChatOpen(true);
      joinChatRoom(chat.id);
      trackOncePerUser(currentUser.id, "first_chat", { listingId });

      if (initialMessage) {
        await sendMessage(chat.id, initialMessage);
      }

      return chat.id;
    } catch (err) {
      console.warn("Start chat API warning, using local fallback:", err.message);
      const listing = listings.find((l) => l.id === listingId);
      const sellerId = listing?.userId || "user_2";
      let existingChat = chats.find(
        (c) =>
          c.listingId === listingId &&
          (c.buyerId === currentUser.id || c.sellerId === currentUser.id)
      );

      if (existingChat) {
        setActiveChatId(existingChat.id);
        setIsChatOpen(true);
        joinChatRoom(existingChat.id);
        return existingChat.id;
      }

      const newChatId = `chat_${Date.now()}`;
      const targetSeller = sellerId === currentUser.id ? "user_3" : sellerId;
      const newChat = {
        id: newChatId,
        listingId,
        buyerId: currentUser.id,
        sellerId: targetSeller,
        activeOffer: null,
        dealConfirmation: {
          buyerConfirmed: false,
          sellerConfirmed: false,
          completedAt: null,
        },
        messages: [
          {
            id: `msg_${Date.now()}`,
            senderId: currentUser.id,
            text:
              initialMessage ||
              `Hi! I am interested in your "${listing?.title || "item"}". Is it still available?`,
            timestamp: new Date().toISOString(),
          },
        ],
        updatedAt: new Date().toISOString(),
      };

      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(newChatId);
      setIsChatOpen(true);
      joinChatRoom(newChatId);
      return newChatId;
    }
  };

  // Send message (optimistic + persist ack or offline outbox queue)
  const sendMessage = async (chatId, text) => {
    if (!currentUser || !text.trim()) return { ok: false, error: "Empty message" };

    setChatError(null);
    const socket = getSocket();
    const cleanText = text.trim();
    const clientMsgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timestamp = new Date().toISOString();
    const optimisticMessage = {
      id: clientMsgId,
      senderId: currentUser.id,
      text: cleanText,
      type: "text",
      status: "sending",
      timestamp,
    };

    setChats((prev) => mergeIncomingChatMessage(prev, chatId, optimisticMessage, null));

    const queueLocally = () => {
      setPendingOutbox((prev) =>
        prev.some((q) => q.id === clientMsgId)
          ? prev
          : [...prev, { id: clientMsgId, chatId, text: cleanText, type: "text", timestamp }]
      );
    };

    const removeFailedMessage = () => {
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? { ...c, messages: (c.messages || []).filter((m) => m.id !== clientMsgId) }
            : c
        )
      );
    };

    if (socket && socket.connected) {
      return new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          queueLocally();
          resolve({ ok: true, queued: true });
        }, 5000);

        socket.emit(
          "send_message",
          {
            id: clientMsgId,
            chatId,
            text: cleanText,
          },
          (ack) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (ack?.ok) {
              if (ack.message) {
                setChats((prev) => mergeIncomingChatMessage(prev, chatId, ack.message, null));
              }
              resolve({ ok: true, message: ack.message });
            } else {
              removeFailedMessage();
              const msg = ack?.error?.message || "Message could not be sent.";
              setChatError(msg);
              resolve({ ok: false, error: msg });
            }
          }
        );
      });
    }

    queueLocally();
    if (typeof navigator === "undefined" || navigator.onLine) {
      try {
        const res = await chatApi.sendMessage(chatId, { id: clientMsgId, text: cleanText });
        setPendingOutbox((prev) => prev.filter((q) => q.id !== clientMsgId));
        if (res?.message) {
          setChats((prev) => mergeIncomingChatMessage(prev, chatId, res.message, res.chat || null));
        }
        return { ok: true, message: res?.message };
      } catch (err) {
        if (err?.status >= 400 && err?.status < 500) {
          setPendingOutbox((prev) => prev.filter((q) => q.id !== clientMsgId));
          removeFailedMessage();
          setChatError(err.message || "Message rejected.");
          return { ok: false, error: err.message };
        }
      }
    }
    return { ok: true, queued: true };
  };

  // Make Offer / Price Negotiation (REST persist-then-emit with server validation)
  const makeOffer = async (chatId, amount, note = "", isFinalPrice = false) => {
    if (!currentUser || !amount) return { ok: false, error: "Invalid offer amount" };
    setChatError(null);
    const numAmount = Number(amount);

    try {
      const res = await chatApi.makeOffer(chatId, {
        amount: numAmount,
        note,
        isFinalPrice,
      });
      if (res?.chat) {
        setChats((prev) =>
          mergeIncomingChatMessage(prev, chatId, res.message, res.chat)
        );
      }
      return { ok: true, data: res };
    } catch (err) {
      setChatError(err.message || "Could not submit offer.");
      return { ok: false, error: err.message };
    }
  };

  // Respond to Offer (accept / decline / counter — seller-only, 24h expiry enforced on server)
  const respondToOffer = async (chatId, action, counterAmount = null, note = "") => {
    if (!currentUser) return { ok: false, error: "Not authenticated" };
    setChatError(null);
    const numCounter = counterAmount ? Number(counterAmount) : null;

    try {
      const res = await chatApi.respondOffer(chatId, {
        action,
        counterAmount: numCounter,
        note,
      });
      if (res?.chat) {
        setChats((prev) =>
          mergeIncomingChatMessage(prev, chatId, res.message, res.chat)
        );
      }
      return { ok: true, data: res };
    } catch (err) {
      setChatError(err.message || "Could not respond to offer.");
      return { ok: false, error: err.message };
    }
  };

  // Confirm Deal Completion with optional agreed final price
  const confirmDeal = async (chatId, agreedPrice = null) => {
    if (!currentUser) return;

    const socket = getSocket();
    const numPrice = agreedPrice ? Number(agreedPrice) : null;

    // Emit via Socket.io
    if (socket && socket.connected) {
      socket.emit("confirm_deal", {
        chatId,
        userId: currentUser.id,
        agreedPrice: numPrice,
      });
    }

    // Call REST API
    const chat = chats.find((c) => c.id === chatId);
    trackOncePerUser(currentUser.id, "first_deal", { chatId });
    if (chat) {
      dealApi.confirmDeal(chat.listingId, { chatId: chat.id, agreedPrice: numPrice }).catch((err) =>
        console.warn("Deal confirm API error:", err.message)
      );
    }
  };

  return (
    <ChatContext.Provider
      value={{
        chats: userChats,
        activeChat,
        activeChatId,
        setActiveChatId,
        isChatOpen,
        setIsChatOpen,
        startChat,
        sendMessage,
        makeOffer,
        respondToOffer,
        confirmDeal,
        dealRatingPrompt,
        setDealRatingPrompt,
        isTyping,
        remoteTypingUser,
        connectionStatus,
        totalUnreadCount,
        outboxCount: pendingOutbox.length,
        isChatsLoading: chatsQuery.isLoading,
        isChatsError: chatsQuery.isError,
        chatError,
        clearChatError: () => setChatError(null),
        refreshChats: fetchLiveChats,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => useContext(ChatContext);
