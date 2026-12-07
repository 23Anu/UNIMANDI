import React, { createContext, useContext, useState, useEffect } from "react";
import { authApi } from "../services/api";
import { connectSocket, resetSocket, registerUserSocket } from "../services/socket";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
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

  // Verify active httpOnly cookie session on initial load
  useEffect(() => {
    let cancelled = false;
    // Remove any legacy localStorage token from prior versions
    try {
      localStorage.removeItem("unimandi_auth_token");
    } catch {
      // ignore storage errors
    }

    authApi
      .getMe()
      .then((res) => {
        if (!cancelled && res?.user) {
          setCurrentUser(res.user);
          setNeedsProfileSetup(!res.user.isProfileComplete);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCurrentUser(null);
          setNeedsProfileSetup(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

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
      } else {
        sessionStorage.removeItem("unimandi_session_user");
        setNeedsProfileSetup(false);
        resetSocket();
      }
    } catch {
      // ignore storage errors
    }
    return undefined;
  }, [currentUser]);

  // ── Google OAuth Login (Students) ────────────────────────────────────────────
  const loginWithGoogle = async (credential) => {
    const res = await authApi.googleVerify(credential);
    resetSocket();
    const user = res.user;
    setCurrentUser(user);
    setNeedsProfileSetup(!user.isProfileComplete);
    return user;
  };

  // ── Store Operator Passcode Login (/store-login) ─────────────────────────────
  const loginAsStoreOperator = async (passcode) => {
    const res = await authApi.storeLogin(passcode);
    resetSocket();
    const user = res.user;
    setCurrentUser(user);
    setNeedsProfileSetup(false);
    if (window.location.pathname === "/store-login") {
      window.history.replaceState({}, "", "/");
    }
    return user;
  };

  // ── Complete Onboarding Profile ──────────────────────────────────────────────
  const completeFullProfile = async (profileData) => {
    if (!currentUser) return;
    const res = await authApi.completeProfile(profileData);
    const updated = res.user || {
      ...currentUser,
      ...profileData,
      isProfileComplete: true,
    };
    setCurrentUser(updated);
    setNeedsProfileSetup(false);
    return updated;
  };

  // ── Update Profile (local sync after API save) ───────────────────────────────
  const updateProfile = (updates) => {
    if (!currentUser) return;
    setCurrentUser((prev) => ({ ...prev, ...updates }));
  };

  // ── Logout ───────────────────────────────────────────────────────────────────
  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session regardless
    }
    resetSocket();
    setCurrentUser(null);
    setNeedsProfileSetup(false);
    sessionStorage.removeItem("unimandi_session_user");
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        needsProfileSetup,
        setNeedsProfileSetup,
        loginWithGoogle,
        loginAsStoreOperator,
        logout,
        updateProfile,
        completeFullProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
