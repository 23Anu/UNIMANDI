import React, { useState, useEffect } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation, useParams } from "react-router-dom";
import { Navbar } from "./components/layout/Navbar";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { Footer } from "./components/layout/Footer";
import { HeroBanner } from "./components/feed/HeroBanner";
import { LiveActivityTicker } from "./components/feed/LiveActivityTicker";
import { CategoryBar } from "./components/feed/CategoryBar";
import { SearchFilterBar } from "./components/feed/SearchFilterBar";
import { ListingCard } from "./components/feed/ListingCard";
import { InFeedSellBanner } from "./components/feed/InFeedSellBanner";
import { ChatDrawer } from "./components/chat/ChatDrawer";
import { MyListingsTabs } from "./components/profile/MyListingsTabs";
import { RatingModal } from "./components/profile/RatingModal";
import { ReportBlockModal } from "./components/safety/ReportBlockModal";
import { LoginScreen } from "./components/auth/LoginScreen";
import { StoreLoginScreen } from "./components/auth/StoreLoginScreen";
import { CompleteProfileScreen } from "./components/auth/CompleteProfileScreen";
import { TanishStoreView } from "./components/store/TanishStoreView";
import { TanishMerchantDashboard } from "./components/store/TanishMerchantDashboard";
import { ToastContainer } from "./components/common/ToastContainer";
import { FloatingChatButton } from "./components/common/FloatingChatButton";
import { Button, EmptyState, ListingGridSkeleton } from "./components/ui";
import { ItemDetailPage } from "./pages/ItemDetailPage";
import { PostItemPage } from "./pages/PostItemPage";
import { OrdersPage } from "./pages/OrdersPage";
import { ProfilePage } from "./pages/ProfilePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import {
  AboutPage,
  FaqPage,
  TermsPage,
  PrivacyPage,
  ContactPage,
} from "./pages/InfoPages";
import { useListings } from "./context/ListingsContext";
import { useChat } from "./context/ChatContext";
import { useAuth } from "./context/AuthContext";
import { Sparkles, Heart, Compass, ShieldAlert } from "lucide-react";

function FeedView({ mode = "home" }) {
  const navigate = useNavigate();
  const {
    filteredListings,
    isLoading,
    isError,
    error,
    refreshListings,
    resetFilters,
  } = useListings();

  const openItem = (listing) => {
    if (listing?.id) navigate(`/item/${listing.id}`);
  };

  if (mode === "browse") {
    return (
      <div className="animate-reveal-up text-left">
        <div className="mb-6">
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-[#1B2A47]">
            Browse Campus Catalog
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Explore books, electronics, lab components, PG rooms, and cycles across campus
          </p>
        </div>

        <CategoryBar />
        <SearchFilterBar />

        {isLoading ? (
          <ListingGridSkeleton count={8} />
        ) : isError ? (
          <EmptyState
            isError
            title="Could not load campus listings"
            message={error?.message || "Check your connection and retry."}
            actionText="Retry"
            onAction={refreshListings}
          />
        ) : filteredListings.length === 0 ? (
          <EmptyState
            title="No items in this category"
            message="Be the first student to list in this category, or reset your filters."
            actionText="Post an Item"
            onAction={() => navigate("/post")}
            secondaryText="Reset Filters"
            onSecondaryAction={resetFilters}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {filteredListings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} onSelectListing={openItem} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="animate-reveal-up">
      <HeroBanner onBrowseClick={() => navigate("/browse")} onPostClick={() => navigate("/post")} />

      <LiveActivityTicker />

      <CategoryBar />
      <SearchFilterBar />

      {/* Official UniMandi SAC Store Quick Card */}
      <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#1B2A47] to-[#243658] text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border border-[#31476E] shadow-card text-left">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#FF8A2A] text-white flex items-center justify-center text-2xl shrink-0 shadow-sm">
            🏪
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-heading font-bold text-base text-white">
                UniMandi Official Store • SAC Counter
              </h3>
              <span className="text-[10px] uppercase font-bold bg-[#FF8A2A] px-2 py-0.5 rounded-full text-white">
                Instant QR Pickup
              </span>
            </div>
            <p className="text-xs text-slate-200 mt-0.5">
              Order Drawing Kits, Official Lab Manuals, Casio Calculators or Exam Packs directly. No counter queues!
            </p>
          </div>
        </div>
        <Button onClick={() => navigate("/store")} variant="primary" size="sm" className="shrink-0">
          <span>Visit UniMandi Store &rarr;</span>
        </Button>
      </div>

      {/* Section Header */}
      <div className="flex items-center justify-between mb-4 text-left">
        <div className="flex items-center gap-2">
          <h2 className="font-heading font-bold text-lg sm:text-xl text-[#1B2A47]">
            Fresh Campus Recommendations
          </h2>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FF8A2A]/15 text-[#C25A0A] border border-[#FF8A2A]/30">
            <Sparkles className="w-3 h-3 text-[#FF8A2A]" />
            Branch &amp; Year Ranked
          </span>
        </div>
        <span className="text-xs text-slate-600 font-medium">
          {filteredListings.length} items available
        </span>
      </div>

      {isLoading ? (
        <ListingGridSkeleton count={8} />
      ) : isError ? (
        <EmptyState
          isError
          title="Could not load campus feed"
          message={error?.message || "Network error while fetching listings."}
          actionText="Retry"
          onAction={refreshListings}
        />
      ) : filteredListings.length === 0 ? (
        <EmptyState
          title="No listings matched your criteria"
          message="Try resetting your category or location filters, or be the first student to post!"
          actionText="Post an Item"
          onAction={() => navigate("/post")}
          secondaryText="View All Items"
          onSecondaryAction={resetFilters}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {filteredListings.slice(0, 4).map((listing) => (
            <ListingCard key={listing.id} listing={listing} onSelectListing={openItem} />
          ))}

          <InFeedSellBanner onPostClick={() => navigate("/post")} />

          {filteredListings.slice(4).map((listing) => (
            <ListingCard key={listing.id} listing={listing} onSelectListing={openItem} />
          ))}
        </div>
      )}
    </div>
  );
}

function SavedView() {
  const navigate = useNavigate();
  const { savedListings } = useListings();

  return (
    <div className="animate-reveal-up text-left">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-[#1B2A47] flex items-center gap-2">
            <Heart className="w-7 h-7 text-[#FF8A2A] fill-[#FF8A2A]" />
            <span>My Saved Wishlist ({savedListings.length})</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Items you have bookmarked for later comparison or deal discussions
          </p>
        </div>

        <Button onClick={() => navigate("/browse")} variant="secondary" size="sm">
          <Compass className="w-4 h-4" />
          <span>Explore More</span>
        </Button>
      </div>

      {savedListings.length === 0 ? (
        <EmptyState
          title="Your Wishlist is Empty"
          message="Tap the heart icon on any listing card to save items you are interested in!"
          actionText="Browse Campus Items"
          onAction={() => navigate("/browse")}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {savedListings.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              onSelectListing={(item) => navigate(`/item/${item.id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ChatsRouteSync() {
  const { id } = useParams();
  const { setActiveChatId, setIsChatOpen } = useChat();

  useEffect(() => {
    if (id) {
      setActiveChatId(id);
    }
    setIsChatOpen(true);
  }, [id, setActiveChatId, setIsChatOpen]);

  return <FeedView mode="home" />;
}

function MerchantRoute({ isMerchant }) {
  const navigate = useNavigate();
  if (!isMerchant) {
    return (
      <div className="py-10">
        <EmptyState
          icon={<ShieldAlert className="w-7 h-7 text-[#FF8A2A]" />}
          title="Merchant Access Required"
          message="Only authorized SAC Store staff can manage pickup passes and counter inventory."
          actionText="Store Staff Login"
          onAction={() => navigate("/store-login")}
          secondaryText="Student SAC Store"
          onSecondaryAction={() => navigate("/store")}
        />
      </div>
    );
  }
  return (
    <div className="animate-reveal-up">
      <TanishMerchantDashboard />
    </div>
  );
}

function MainContent() {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser, needsProfileSetup } = useAuth();
  const { isChatOpen, setIsChatOpen, dealRatingPrompt, setDealRatingPrompt } = useChat();
  const [reportListing, setReportListing] = useState(null);

  const isStoreMerchant =
    currentUser?.role === "merchant" || currentUser?.role === "admin" || currentUser?.id === "user_kampus_store";

  const publicRoutes = (
    <>
      <Route path="/about" element={<AboutPage />} />
      <Route path="/faq" element={<FaqPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/contact" element={<ContactPage />} />
    </>
  );

  // Unauthenticated routes
  if (!currentUser) {
    return (
      <Routes>
        <Route
          path="/store-login"
          element={<StoreLoginScreen onBackToStudentLogin={() => navigate("/")} />}
        />
        <Route
          path="/about"
          element={
            <div className="min-h-screen bg-[#FDFDFB] px-4 py-6">
              <AboutPage />
            </div>
          }
        />
        <Route
          path="/faq"
          element={
            <div className="min-h-screen bg-[#FDFDFB] px-4 py-6">
              <FaqPage />
            </div>
          }
        />
        <Route
          path="/terms"
          element={
            <div className="min-h-screen bg-[#FDFDFB] px-4 py-6">
              <TermsPage />
            </div>
          }
        />
        <Route
          path="/privacy"
          element={
            <div className="min-h-screen bg-[#FDFDFB] px-4 py-6">
              <PrivacyPage />
            </div>
          }
        />
        <Route
          path="/contact"
          element={
            <div className="min-h-screen bg-[#FDFDFB] px-4 py-6">
              <ContactPage />
            </div>
          }
        />
        <Route
          path="*"
          element={<LoginScreen onNavigateStoreLogin={() => navigate("/store-login")} />}
        />
      </Routes>
    );
  }

  if (needsProfileSetup || !currentUser.isProfileComplete) {
    return <CompleteProfileScreen />;
  }

  const handleCloseChatDrawer = () => {
    setIsChatOpen(false);
    if (location.pathname.startsWith("/chats")) {
      navigate("/", { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFDFB] text-[#1B2A47]">
      <ToastContainer onOpenChat={(chatId) => navigate(chatId ? `/chats/${chatId}` : "/chats")} />

      <Navbar
        onOpenPostModal={() => navigate("/post")}
        onOpenChatDrawer={() => {
          setIsChatOpen(true);
          navigate("/chats");
        }}
        onOpenProfileView={() => navigate("/profile")}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12">
        <Routes>
          <Route path="/" element={<FeedView mode="home" />} />
          <Route path="/browse" element={<FeedView mode="browse" />} />
          <Route
            path="/item/:id"
            element={<ItemDetailPage onOpenReportModal={(item) => setReportListing(item)} />}
          />
          <Route path="/post" element={<PostItemPage />} />
          <Route path="/chats" element={<ChatsRouteSync />} />
          <Route path="/chats/:id" element={<ChatsRouteSync />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/:id" element={<ProfilePage />} />
          <Route
            path="/mylistings"
            element={
              <div className="animate-reveal-up">
                <MyListingsTabs
                  onOpenPostModal={() => navigate("/post")}
                  onSelectListing={(item) => navigate(`/item/${item.id}`)}
                />
              </div>
            }
          />
          <Route
            path="/saved"
            element={<SavedView />}
          />
          <Route
            path="/store"
            element={
              <div className="animate-reveal-up">
                {isStoreMerchant ? <TanishMerchantDashboard /> : <TanishStoreView />}
              </div>
            }
          />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/merchant" element={<MerchantRoute isMerchant={isStoreMerchant} />} />
          <Route
            path="/store-login"
            element={<Navigate to={isStoreMerchant ? "/merchant" : "/store"} replace />}
          />
          {publicRoutes}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <ChatDrawer
        isOpen={isChatOpen}
        onClose={handleCloseChatDrawer}
        onOpenRatingModal={(dealInfo) => {
          setDealRatingPrompt(dealInfo);
        }}
      />

      <RatingModal
        isOpen={Boolean(dealRatingPrompt)}
        dealInfo={dealRatingPrompt}
        onClose={() => setDealRatingPrompt(null)}
        onSubmitRating={() => {}}
      />

      <ReportBlockModal
        isOpen={Boolean(reportListing)}
        targetListing={reportListing}
        onClose={() => setReportListing(null)}
      />

      <FloatingChatButton onOpenChat={() => setIsChatOpen(true)} />

      <MobileBottomNav
        onOpenPostModal={() => navigate("/post")}
        onOpenChatDrawer={() => {
          setIsChatOpen(true);
          navigate("/chats");
        }}
        onOpenProfileView={() => navigate("/profile")}
      />

      <Footer />
    </div>
  );
}

export default function App() {
  return <MainContent />;
}
