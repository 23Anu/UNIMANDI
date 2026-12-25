import React, { Suspense, lazy } from "react";
import { Routes, Route, useNavigate } from "react-router-dom";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { LoginScreen } from "./components/auth/LoginScreen";
import { ListingGridSkeleton } from "./components/ui";
import { useAuth } from "./context/AuthContext";
import { usePreLaunchMode } from "./config/launchConfig";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

const ComingSoonPage = lazy(() =>
  import("./pages/ComingSoonPage").then((m) => ({ default: m.ComingSoonPage }))
);
const AuthenticatedApp = lazy(() => import("./AuthenticatedApp.jsx"));
const StoreLoginScreen = lazy(() =>
  import("./components/auth/StoreLoginScreen").then((m) => ({ default: m.StoreLoginScreen }))
);
const AboutPage = lazy(() =>
  import("./pages/InfoPages").then((m) => ({ default: m.AboutPage }))
);
const FaqPage = lazy(() =>
  import("./pages/InfoPages").then((m) => ({ default: m.FaqPage }))
);
const TermsPage = lazy(() =>
  import("./pages/InfoPages").then((m) => ({ default: m.TermsPage }))
);
const PrivacyPage = lazy(() =>
  import("./pages/InfoPages").then((m) => ({ default: m.PrivacyPage }))
);
const ContactPage = lazy(() =>
  import("./pages/InfoPages").then((m) => ({ default: m.ContactPage }))
);

function PublicShell() {
  const navigate = useNavigate();

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <Suspense fallback={<div className="max-w-6xl mx-auto p-6"><ListingGridSkeleton count={4} /></div>}>
        <Routes>
          <Route
            path="/store-login"
            element={<StoreLoginScreen onBackToStudentLogin={() => navigate("/")} />}
          />
          <Route
            path="/about"
            element={
              <div className="min-h-screen bg-brand-canvas px-4 py-6">
                <AboutPage />
              </div>
            }
          />
          <Route
            path="/faq"
            element={
              <div className="min-h-screen bg-brand-canvas px-4 py-6">
                <FaqPage />
              </div>
            }
          />
          <Route
            path="/terms"
            element={
              <div className="min-h-screen bg-brand-canvas px-4 py-6">
                <TermsPage />
              </div>
            }
          />
          <Route
            path="/privacy"
            element={
              <div className="min-h-screen bg-brand-canvas px-4 py-6">
                <PrivacyPage />
              </div>
            }
          />
          <Route
            path="/contact"
            element={
              <div className="min-h-screen bg-brand-canvas px-4 py-6">
                <ContactPage />
              </div>
            }
          />
          <Route
            path="*"
            element={<LoginScreen onNavigateStoreLogin={() => navigate("/store-login")} />}
          />
        </Routes>
      </Suspense>
    </GoogleOAuthProvider>
  );
}

export default function App() {
  const preLaunchMode = usePreLaunchMode();
  const { currentUser } = useAuth();

  if (preLaunchMode === "checking") {
    return (
      <div
        aria-busy="true"
        className="min-h-screen bg-brand-canvas flex items-center justify-center"
      >
        <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-card flex items-center justify-center animate-pulse">
          <img src="/logo-96.webp" alt="UniMandi" width={32} height={32} className="w-8 h-8 object-contain" />
        </div>
      </div>
    );
  }

  if (preLaunchMode === true) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-brand-canvas" />}>
        <ComingSoonPage />
      </Suspense>
    );
  }

  if (!currentUser) {
    return <PublicShell />;
  }

  return (
    <Suspense fallback={<div className="max-w-7xl mx-auto p-6"><ListingGridSkeleton count={6} /></div>}>
      <AuthenticatedApp />
    </Suspense>
  );
}
