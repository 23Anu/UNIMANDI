let activeSocket = null;
const socketSubscribers = new Set();

export const resolveSocketUrl = () => {
  if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;

  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
    return "http://localhost:5000";
  }

  return window.location.origin;
};

const notifySubscribers = () => {
  socketSubscribers.forEach((cb) => {
    try {
      cb(activeSocket);
    } catch {
      /* ignore subscriber errors */
    }
  });
};

/**
 * Dynamically load socket.io-client and create an authenticated client
 * inside React useEffect so unauthenticated routes never download socket JS.
 */
export const createManagedSocket = async () => {
  const { io } = await import("socket.io-client");
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }

  const socket = io(resolveSocketUrl(), {
    transports: ["websocket", "polling"],
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  activeSocket = socket;
  notifySubscribers();
  return socket;
};

export const disposeManagedSocket = (socket) => {
  if (!socket) return;
  socket.disconnect();
  if (activeSocket === socket) {
    activeSocket = null;
    notifySubscribers();
  }
};

export const subscribeActiveSocket = (cb) => {
  socketSubscribers.add(cb);
  cb(activeSocket);
  return () => {
    socketSubscribers.delete(cb);
  };
};

export const getSocket = () => activeSocket;

export const resetSocket = () => {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
    notifySubscribers();
  }
};

export const registerUserSocket = (socket = activeSocket) => {
  if (socket && socket.connected) {
    socket.emit("register_user");
  }
};

export const joinChatRoom = (chatId, socket = activeSocket) => {
  if (socket && chatId && socket.connected) {
    socket.emit("join_chat", chatId);
  }
};

export const leaveChatRoom = (chatId, socket = activeSocket) => {
  if (socket && chatId && socket.connected) {
    socket.emit("leave_chat", chatId);
  }
};
