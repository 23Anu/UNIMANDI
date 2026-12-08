import React, { createContext, useContext, useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { authApi, userApi } from "../services/api";
import { connectSocket, resetSocket, registerUserSocket } from "../services/socket";
import { trackOncePerUser } from "../utils/analytics";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem("unimandi_session_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [needsProfileSetup, setNeedsProfileSetup] = useState(() => {
    try {
      const saved = sessionStorage.getItem("unimandi_session_user");
      const user = saved ? JSON.parse(saved) : null;
      return user ? !user.isProfileComplete : false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.removeItem("unimandi_auth_token");
    } catch {
      /* ignore storage errors */
    }
  }, []);

  // Verify active httpOnly cookie session via TanStack Query
  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => authApi.getMe(),
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (meQuery.isSuccess && meQuery.data?.user) {
      setCurrentUser(meQuery.data.user);
      setNeedsProfileSetup(!meQuery.data.user.isProfileComplete);
    } else if (meQuery.isError) {
      setCurrentUser(null);
      setNeedsProfileSetup(false);
    }
  }, [meQuery.isSuccess, meQuery.isError, meQuery.data]);

  // Sync user state and authenticated socket connection
  useEffect(() => {
    try {
      if (currentUser) {
        sessionStorage.setItem("unimandi_session_user", JSON.stringify(currentUser));
        setNeedsProfileSetup(!currentUser.isProfileComplete);

        const socket = connectSocket();
        socket.on("connect", registerUserSocket);
        if (socket.connected) {
          registerUserSocket();
        }
        return () => {
          socket.off("connect", registerUserSocket);
        };
      }
      sessionStorage.removeItem("unimandi_session_user");
      setNeedsProfileSetup(false);
      resetSocket();
    } catch {
      /* ignore storage errors */
    }
    return undefined;
  }, [currentUser]);

  const loginWithGoogle = async (credential, captchaToken) => {
    const res = await authApi.googleVerify(credential, captchaToken);
    resetSocket();
    const user = res.user;
    setCurrentUser(user);
    setNeedsProfileSetup(!user.isProfileComplete);
    queryClient.setQueryData(["auth", "me"], { user });
    if (!user.isProfileComplete) {
      trackOncePerUser(user.id, "signup", { method: "google" });
    }
    void queryClient.invalidateQueries({ queryKey: ["listings"] });
    void queryClient.invalidateQueries({ queryKey: ["store"] });
    void queryClient.invalidateQueries({ queryKey: ["chats"] });
    return user;
  };

  const loginAsStoreOperator = async (passcode) => {
    const res = await authApi.storeLogin(passcode);
    resetSocket();
    const user = res.user;
    setCurrentUser(user);
    setNeedsProfileSetup(false);
    queryClient.setQueryData(["auth", "me"], { user });
    void queryClient.invalidateQueries({ queryKey: ["store"] });
    if (window.location.pathname === "/store-login") {
      navigate("/merchant", { replace: true });
    }
    return user;
  };

  const completeFullProfile = async (profileData) => {
    if (!currentUser) return null;
    const res = await authApi.completeProfile(profileData);
    const updated = res.user || {
      ...currentUser,
      ...profileData,
      isProfileComplete: true,
    };
    setCurrentUser(updated);
    setNeedsProfileSetup(false);
    queryClient.setQueryData(["auth", "me"], { user: updated });
    trackOncePerUser(updated.id, "profile_completed", { branch: updated.branch });
    return updated;
  };

  const updateProfile = (updates) => {
    if (!currentUser) return;
    setCurrentUser((prev) => {
      const next = { ...prev, ...updates };
      queryClient.setQueryData(["auth", "me"], { user: next });
      return next;
    });
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      /* ignore logout network errors */
    }
    resetSocket();
    setCurrentUser(null);
    setNeedsProfileSetup(false);
    sessionStorage.removeItem("unimandi_session_user");
    queryClient.clear();
    navigate("/", { replace: true });
  };

  const deleteAccountAndData = async () => {
    await userApi.deleteMyAccount();
    resetSocket();
    setCurrentUser(null);
    setNeedsProfileSetup(false);
    sessionStorage.removeItem("unimandi_session_user");
    queryClient.clear();
    navigate("/", { replace: true });
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        needsProfileSetup,
        setNeedsProfileSetup,
        isAuthLoading: meQuery.isLoading && !currentUser,
        loginWithGoogle,
        loginAsStoreOperator,
        logout,
        deleteAccountAndData,
        updateProfile,
        completeFullProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
