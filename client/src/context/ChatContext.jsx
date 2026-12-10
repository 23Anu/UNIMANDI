import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./AuthContext";
import { useListings } from "./ListingsContext";
import { initialUsers } from "../data/seedListings";
import { chatApi, dealApi } from "../services/api";
import {
  createManagedSocket,
  disposeManagedSocket,
  joinChatRoom,
} from "../services/socket";
import { trackOncePerUser } from "../utils/analytics";

const ChatContext = createContext();
const OUTBOX_STORAGE_KEY = "unimandi_chat_outbox_v1";

const getMessageClientKey = (m) => m?.clientId || m?.id || null;

const mergeIncomingChatMessage = (existingChats, chatId, message, chatPayload) => {
  const nextChats = [...existingChats];
  const index = nextChats.findIndex((c) => c.id === chatId);

  if (index === -1) {
    return chatPayload ? [chatPayload, ...nextChats] : nextChats;
  }

  const current = nextChats[index] || {};
  const currentMessages = Array.isArray(current.messages) ? current.messages : [];
  const incomingClientId = getMessageClientKey(message);
  const existingIdx = currentMessages.findIndex(
    (m) =>
      (incomingClientId && (m.clientId === incomingClientId || m.id === incomingClientId)) ||
      (message?.id && m.id === message.id) ||
      (!incomingClientId &&
        m.senderId === message?.senderId &&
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
  const mergedList = [];
  const findExistingIdx = (msg) => {
    const cid = getMessageClientKey(msg);
    return mergedList.findIndex(
      (existing) =>
        (cid && (existing.clientId === cid || existing.id === cid)) ||
        (msg?.id && existing.id === msg.id)
    );
  };

  for (const m of current.messages || []) {
    if (m) mergedList.push(m);
  }
  for (const m of incomingMessages || []) {
    if (!m) continue;
    const idx = findExistingIdx(m);
    if (idx !== -1) {
      mergedList[idx] = { ...mergedList[idx], ...m };
    } else {
      mergedList.push(m);
    }
  }
  const mergedMessages = mergedList.sort(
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

  const [chats, setChats] = useState([]);

  const chatsQuery = useQuery({
    queryKey: ["chats", currentUser?.id],
    queryFn: () => chatApi.getUserChats(),
    enabled: Boolean(currentUser),
    staleTime: 15_000,
  });

  useEffect(() => {
    if (!currentUser) {
      setChats([]);
      setActiveChatId(null);
      return;
    }
    if (chatsQuery.data?.chats) {
      setChats(chatsQuery.data.chats);
    }
  }, [currentUser, chatsQuery.data]);

  const [pendingOutbox, setPendingOutbox] = useState(() => {
    try {
      const saved = localStorage.getItem(OUTBOX_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activeChatId, setActiveChatId] = useState(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [dealRatingPrompt, setDealRatingPrompt] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const [remoteTypingUser, setRemoteTypingUser] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState(() =>
    typeof navigator !== "undefined" && !navigator.onLine ? "disconnected" : "reconnecting"
  );
  const [chatError, setChatError] = useState(null);

  const socketRef = useRef(null);
  const activeChatIdRef = useRef(activeChatId);
  const isChatOpenRef = useRef(isChatOpen);
  const chatsRef = useRef(chats);
  const outboxRef = useRef(pendingOutbox);
  const flushingRef = useRef(false);
  const registeredUsersRef = useRef(registeredUsers);
  const updateListingStatusRef = useRef(updateListingStatus);

  useEffect(() => {
    registeredUsersRef.current = registeredUsers;
  }, [registeredUsers]);

  useEffect(() => {
    updateListingStatusRef.current = updateListingStatus;
  }, [updateListingStatus]);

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
          const res = await chatApi.getMessages(
            chat.id,
            lastSyncedMsg?.timestamp ? { since: lastSyncedMsg.timestamp, limit: 100 } : { limit: 100 }
          );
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

  const reloadChatHistory = useCallback(
    async (chatId) => {
      if (!currentUser || !chatId) return;
      try {
        const res = await chatApi.getMessages(chatId, { limit: 100 });
        if (res?.messages || res?.chat) {
          setChats((prev) =>
            mergeMissedMessagesIntoChats(prev, chatId, res.messages || [], res.chat || null)
          );
        }
      } catch (err) {
        console.warn("Could not reload chat history:", err.message);
      }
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
            clientId: item.clientId || item.id,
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
                  ? { ...c, messages: (c.messages || []).filter((m) => m.id !== item.id && m.clientId !== item.clientId) }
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

  // Create authenticated socket ONCE per logged-in user inside useEffect, clean up all listeners on unmount
  useEffect(() => {
    if (!currentUser?.id) {
      socketRef.current = null;
      setConnectionStatus("disconnected");
      return undefined;
    }

    let cancelled = false;
    let socket = null;

    const joinAllRooms = (chatList = chatsRef.current) => {
      if (!socket) return;
      const ids = new Set(
        (chatList || [])
          .filter((c) => c?.id && (c.buyerId === currentUser.id || c.sellerId === currentUser.id))
          .map((c) => c.id)
      );
      if (activeChatIdRef.current) {
        ids.add(activeChatIdRef.current);
      }
      ids.forEach((cid) => joinChatRoom(cid, socket));
    };

    const handleConnect = async () => {
      if (!socket || cancelled) return;
      setConnectionStatus("connected");
      socket.emit("register_user");
      const latestChats = await fetchLiveChats();
      joinAllRooms(latestChats);
      if (activeChatIdRef.current) {
        await reloadChatHistory(activeChatIdRef.current);
      }
      await flushOutbox();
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
      if (!socket) return;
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

    // Real-time listeners with clientId deduplication
    const handleNewMessage = ({ chatId, message, chat: updatedChat, updatedAt }) => {
      setChats((prev) =>
        mergeIncomingChatMessage(
          prev,
          chatId,
          message,
          updatedChat || (updatedAt ? { updatedAt } : null)
        )
      );
      if (
        isChatOpenRef.current &&
        activeChatIdRef.current === chatId &&
        message?.senderId !== currentUser.id &&
        message?.senderId !== "system"
      ) {
        if (socket?.connected) socket.emit("mark_read", { chatId });
        chatApi.markRead(chatId).catch(() => {});
      }
    };

    const handleChatCreated = ({ chat: createdChat }) => {
      if (!createdChat?.id) return;
      if (socket) joinChatRoom(createdChat.id, socket);
      setChats((prev) => {
        if (prev.some((c) => c.id === createdChat.id)) {
          return prev.map((c) => (c.id === createdChat.id ? { ...c, ...createdChat } : c));
        }
        return [createdChat, ...prev];
      });
    };

    const handleOfferUpdated = ({ chatId, activeOffer, message, chat: updatedChat, finalAmount }) => {
      setChats((prev) => {
        const nextChats = [...prev];
        const index = nextChats.findIndex((c) => c.id === chatId);
        if (index === -1) {
          return updatedChat ? [updatedChat, ...nextChats] : nextChats;
        }

        const currentChat = nextChats[index];
        const currentMessages = Array.isArray(currentChat.messages) ? currentChat.messages : [];
        const msgExists =
          message &&
          currentMessages.some(
            (m) =>
              (message.id && m.id === message.id) ||
              (message.clientId && m.clientId === message.clientId)
          );
        const merged = {
          ...currentChat,
          ...(updatedChat ? { updatedAt: updatedChat.updatedAt, deal: updatedChat.deal ?? currentChat.deal } : {}),
          activeOffer: activeOffer !== undefined ? activeOffer : currentChat.activeOffer,
          finalAmount: finalAmount !== undefined ? finalAmount : currentChat.finalAmount,
          messages: message && !msgExists ? [...currentMessages, message] : currentMessages,
          updatedAt: new Date().toISOString(),
        };

        nextChats.splice(index, 1, merged);
        return nextChats;
      });
    };

    const handleDealPassEvent = ({
      chatId,
      deal,
      listingStatus,
      listing,
      dealConfirmation,
    }) => {
      if (!chatId) return;
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                deal: deal ?? c.deal,
                dealConfirmation: dealConfirmation ?? c.dealConfirmation,
                listing: listing ? { ...(c.listing || {}), ...listing } : listingStatus && c.listing ? { ...c.listing, status: listingStatus } : c.listing,
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );
      if (listing?.id && listingStatus) {
        updateListingStatusRef.current?.(listing.id, listingStatus);
      }
    };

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
                listing: listing
                  ? { ...(c.listing || {}), ...listing }
                  : listingStatus && c.listing
                    ? { ...c.listing, status: listingStatus }
                    : c.listing,
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );

      if (listing) {
        updateListingStatusRef.current?.(listing.id, listingStatus);
      }

      if (isBothConfirmed) {
        const chat = chatsRef.current.find((c) => c.id === chatId);
        if (chat) {
          const isBuyer = chat.buyerId === currentUser.id;
          const otherUserId = isBuyer ? chat.sellerId : chat.buyerId;
          const known = registeredUsersRef.current || initialUsers;
          const otherUser = known.find((u) => u.id === otherUserId);

          setDealRatingPrompt({
            listingId: chat.listingId,
            targetUserId: otherUserId,
            targetUserName: otherUser?.name || "Campus Peer",
            chatId: chat.id,
          });
        }
      }
    };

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
            unreadCount: readerId === currentUser.id ? 0 : c.unreadCount,
          };
        })
      );
    };

    const handleUserTyping = ({ chatId, userName }) => {
      if (chatId === activeChatIdRef.current) {
        setRemoteTypingUser(userName);
      }
    };

    const handleUserStopTyping = ({ chatId }) => {
      if (chatId === activeChatIdRef.current) {
        setRemoteTypingUser(null);
      }
    };

    const handleSocketError = (errPayload) => {
      if (errPayload?.message) {
        setChatError(errPayload.message);
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    void createManagedSocket().then((created) => {
      if (cancelled) {
        disposeManagedSocket(created);
        return;
      }
      socket = created;
      socketRef.current = created;

      socket.on("connect", handleConnect);
      socket.on("disconnect", handleDisconnect);
      socket.on("connect_error", handleDisconnect);
      socket.io?.on("reconnect_attempt", handleReconnectAttempt);
      socket.on("new_message", handleNewMessage);
      socket.on("chat_created", handleChatCreated);
      socket.on("offer_updated", handleOfferUpdated);
      socket.on("deal_pass_issued", handleDealPassEvent);
      socket.on("deal_pass_redeemed", handleDealPassEvent);
      socket.on("deal_status_updated", handleDealStatusUpdated);
      socket.on("messages_read", handleMessagesRead);
      socket.on("user_typing", handleUserTyping);
      socket.on("user_stop_typing", handleUserStopTyping);
      socket.on("error", handleSocketError);

      if (socket.connected) {
        void handleConnect();
      }
    });

    return () => {
      cancelled = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (socket) {
        socket.off("connect", handleConnect);
        socket.off("disconnect", handleDisconnect);
        socket.off("connect_error", handleDisconnect);
        socket.io?.off("reconnect_attempt", handleReconnectAttempt);
        socket.off("new_message", handleNewMessage);
        socket.off("chat_created", handleChatCreated);
        socket.off("offer_updated", handleOfferUpdated);
        socket.off("deal_pass_issued", handleDealPassEvent);
        socket.off("deal_pass_redeemed", handleDealPassEvent);
        socket.off("deal_status_updated", handleDealStatusUpdated);
        socket.off("messages_read", handleMessagesRead);
        socket.off("user_typing", handleUserTyping);
        socket.off("user_stop_typing", handleUserStopTyping);
        socket.off("error", handleSocketError);
        disposeManagedSocket(socket);
        if (socketRef.current === socket) {
          socketRef.current = null;
        }
      }
    };
  }, [currentUser?.id, fetchLiveChats, flushOutbox, reloadChatHistory, syncMissedMessages]);

  // Ensure every loaded/new chat room is joined, and reload active chat history on selection
  const chatIdsKey = chats.map((c) => c.id).join(",");
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !currentUser?.id) return;
    chatsRef.current.forEach((c) => {
      if (c?.id && (c.buyerId === currentUser.id || c.sellerId === currentUser.id)) {
        joinChatRoom(c.id, socket);
      }
    });
  }, [chatIdsKey, connectionStatus, currentUser?.id]);

  useEffect(() => {
    if (!activeChatId || !currentUser?.id) return;
    const socket = socketRef.current;
    if (socket && socket.connected) {
      joinChatRoom(activeChatId, socket);
    }
    void reloadChatHistory(activeChatId);
  }, [activeChatId, currentUser?.id, reloadChatHistory]);

  const currentUserId = currentUser?.id;

  useEffect(() => {
    if (!currentUserId || !isChatOpen || !activeChatId) return;
    const socket = socketRef.current;
    if (socket && socket.connected) {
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
            m.senderId !== currentUserId && m.senderId !== "system" && m.status !== "read"
              ? { ...m, status: "read", readAt: m.readAt || now }
              : m
          ),
        };
      })
    );
  }, [currentUserId, isChatOpen, activeChatId]);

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

  // Start chat with seller (always server-authoritative listing+buyer room)
  const startChat = async (listingId, initialMessage = null) => {
    if (!currentUser) return null;

    setChatError(null);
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
      joinChatRoom(chat.id, socketRef.current);
      trackOncePerUser(currentUser.id, "first_chat", { listingId });

      if (initialMessage) {
        await sendMessage(chat.id, initialMessage);
      }

      return chat.id;
    } catch (err) {
      setChatError(err?.message || "Could not start chat conversation.");
      return null;
    }
  };

  // Send message (optimistic + clientId deduplication + server DB persist-before-emit)
  const sendMessage = async (chatId, text) => {
    if (!currentUser || !text.trim()) return { ok: false, error: "Empty message" };

    setChatError(null);
    const socket = socketRef.current;
    const cleanText = text.trim();
    const clientId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `cid_${crypto.randomUUID()}`
        : `cid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const timestamp = new Date().toISOString();
    const optimisticMessage = {
      id: clientId,
      clientId,
      senderId: currentUser.id,
      text: cleanText,
      type: "text",
      status: "sending",
      timestamp,
    };

    setChats((prev) => mergeIncomingChatMessage(prev, chatId, optimisticMessage, null));

    const queueLocally = () => {
      setPendingOutbox((prev) =>
        prev.some((q) => q.id === clientId || q.clientId === clientId)
          ? prev
          : [...prev, { id: clientId, clientId, chatId, text: cleanText, type: "text", timestamp }]
      );
    };

    const removeFailedMessage = () => {
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                messages: (c.messages || []).filter(
                  (m) => m.id !== clientId && m.clientId !== clientId
                ),
              }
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
            id: clientId,
            clientId,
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
        const res = await chatApi.sendMessage(chatId, {
          id: clientId,
          clientId,
          text: cleanText,
        });
        setPendingOutbox((prev) =>
          prev.filter((q) => q.id !== clientId && q.clientId !== clientId)
        );
        if (res?.message) {
          setChats((prev) => mergeIncomingChatMessage(prev, chatId, res.message, res.chat || null));
        }
        return { ok: true, message: res?.message };
      } catch (err) {
        if (err?.status >= 400 && err?.status < 500) {
          setPendingOutbox((prev) =>
            prev.filter((q) => q.id !== clientId && q.clientId !== clientId)
          );
          removeFailedMessage();
          setChatError(err.message || "Message rejected.");
          return { ok: false, error: err.message };
        }
      }
    }
    return { ok: true, queued: true };
  };

  // Make Offer / Price Negotiation (either side can propose)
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
      if (res?.message || res?.activeOffer) {
        setChats((prev) =>
          mergeIncomingChatMessage(prev, chatId, res.message || null, {
            ...(res.chat || {}),
            ...(res.activeOffer ? { activeOffer: res.activeOffer } : {}),
          })
        );
      }
      return { ok: true, data: res };
    } catch (err) {
      setChatError(err.message || "Could not submit offer.");
      return { ok: false, error: err.message };
    }
  };

  // Respond to Offer (accept / decline / counter — only the OTHER party can accept/respond)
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
      if (res?.message || res?.activeOffer) {
        setChats((prev) =>
          mergeIncomingChatMessage(prev, chatId, res.message || null, {
            ...(res.chat || {}),
            ...(res.activeOffer !== undefined ? { activeOffer: res.activeOffer } : {}),
            ...(res.finalAmount !== undefined ? { finalAmount: res.finalAmount } : {}),
          })
        );
      }
      return { ok: true, data: res };
    } catch (err) {
      setChatError(err.message || "Could not respond to offer.");
      return { ok: false, error: err.message };
    }
  };

  // Server-priced Razorpay order creation & verification + single-use pass redemption
  const createDealPaymentOrder = async (chatId, options = {}) => {
    setChatError(null);
    return dealApi.createPaymentOrder(chatId, options);
  };

  const verifyDealPayment = async (chatId, payload) => {
    setChatError(null);
    const res = await dealApi.verifyPayment(chatId, payload);
    if (res?.deal) {
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                deal: res.deal,
                finalAmount: res.deal.agreedPrice ?? c.finalAmount,
                listing: res.listing ? { ...(c.listing || {}), ...res.listing } : c.listing,
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );
      if (res.listing?.id && res.listingStatus) {
        updateListingStatusRef.current?.(res.listing.id, res.listingStatus);
      }
    }
    return res;
  };

  const redeemDealPass = async (chatId, passCode) => {
    setChatError(null);
    const res = await dealApi.redeemPass(chatId, { passCode });
    if (res?.deal) {
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                deal: res.deal,
                dealConfirmation: res.dealConfirmation ?? c.dealConfirmation,
                listing: res.listing ? { ...(c.listing || {}), ...res.listing } : c.listing,
                updatedAt: new Date().toISOString(),
              }
            : c
        )
      );
      if (res.listing?.id && res.listingStatus) {
        updateListingStatusRef.current?.(res.listing.id, res.listingStatus);
      }
    }
    return res;
  };

  // Confirm Deal Completion (legacy/fallback lock)
  const confirmDeal = async (chatId, agreedPrice = null) => {
    if (!currentUser) return;

    const socket = socketRef.current;
    const numPrice = agreedPrice ? Number(agreedPrice) : null;

    if (socket && socket.connected) {
      socket.emit("confirm_deal", {
        chatId,
        agreedPrice: numPrice,
      });
    }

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
        createDealPaymentOrder,
        verifyDealPayment,
        redeemDealPass,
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
