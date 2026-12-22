import React, { useState, useEffect, Suspense, lazy } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation, useParams } from "react-router-dom";
import { StoreProvider } from "./context/StoreContext";
import { ListingsProvider, useListings } from "./context/ListingsContext";
import { ChatProvider, useChat } from "./context/ChatContext";
import { useAuth } from "./context/AuthContext";
import { Navbar } from "./components/layout/Navbar";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { Footer } from "./components/layout/Footer";
import { HeroBanner } from "./components/feed/HeroBanner";
import { CategoryBar } from "./components/feed/CategoryBar";
import { SearchFilterBar } from "./components/feed/SearchFilterBar";
import { ListingCard } from "./components/feed/ListingCard";
import { InFeedSellBanner } from "./components/feed/InFeedSellBanner";
import { FloatingChatButton } from "./components/common/FloatingChatButton";
import { Button, EmptyState, ListingGridSkeleton } from "./components/ui";
import { Sparkles, Heart, Compass, ShieldAlert, Store, ArrowRight } from "lucide-react";

const CompleteProfileScreen = lazy(() =>
  import("./components/auth/CompleteProfileScreen").then((m) => ({
    default: m.CompleteProfileScreen,
  }))
);
const ToastContainer = lazy(() =>
  import("./components/common/ToastContainer").then((m) => ({ default: m.ToastContainer }))
);
const PwaInstallPrompt = lazy(() =>
  import("./components/common/PwaInstallPrompt").then((m) => ({ default: m.PwaInstallPrompt }))
);
const ChatDrawer = lazy(() =>
  import("./components/chat/ChatDrawer").then((m) => ({ default: m.ChatDrawer }))
);
const MyListingsTabs = lazy(() =>
  import("./components/profile/MyListingsTabs").then((m) => ({ default: m.MyListingsTabs }))
);
const RatingModal = lazy(() =>
  import("./components/profile/RatingModal").then((m) => ({ default: m.RatingModal }))
);
const ReportBlockModal = lazy(() =>
  import("./components/safety/ReportBlockModal").then((m) => ({ default: m.ReportBlockModal }))
);
const StoreLoginScreen = lazy(() =>
  import("./components/auth/StoreLoginScreen").then((m) => ({ default: m.StoreLoginScreen }))
);
const SacStoreView = lazy(() =>
  import("./components/store/SacStoreView").then((m) => ({ default: m.SacStoreView }))
);
const MerchantDashboard = lazy(() =>
  import("./components/store/MerchantDashboard").then((m) => ({ default: m.MerchantDashboard }))
);
const ItemDetailPage = lazy(() =>
  import("./pages/ItemDetailPage").then((m) => ({ default: m.ItemDetailPage }))
);
const PostItemPage = lazy(() =>
  import("./pages/PostItemPage").then((m) => ({ default: m.PostItemPage }))
);
const OrdersPage = lazy(() =>
  import("./pages/OrdersPage").then((m) => ({ default: m.OrdersPage }))
);
const ProfilePage = lazy(() =>
  import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage }))
);
const AdminPage = lazy(() =>
  import("./pages/AdminPage").then((m) => ({ default: m.AdminPage }))
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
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

const PAGE_BATCH_SIZE = 12;

function FeedView({ mode = "home" }) {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const {
    listings,
    filteredListings,
    isLoading,
    isError,
    error,
    refreshListings,
    resetFilters,
  } = useListings();
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_BATCH_SIZE);
  }, [filteredListings.length]);

  const openItem = (listing) => {
    if (listing?.id) navigate(`/item/${listing.id}`);
  };

  const forYouListings = listings
    .filter(
      (item) =>
        !item.isExpired &&
        !item.isHidden &&
        item.status === "Available" &&
        currentUser &&
        (item.targetBranch === currentUser.branch || item.targetYear === currentUser.year)
    )
    .slice(0, 4);

  const visibleListings = filteredListings.slice(0, visibleCount);
  const hasMoreListings = visibleCount < filteredListings.length;

  if (mode === "browse") {
    return (
      <div className="animate-reveal-up text-left">
        <div className="mb-4">
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-brand-navy">
            Browse Campus Catalog
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Explore books, electronics, lab components, PG rooms, and cycles across campus
          </p>
        </div>

        <SearchFilterBar />
        <CategoryBar />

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
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {visibleListings.map((listing) => (
                <ListingCard key={listing.id} listing={listing} onSelectListing={openItem} />
              ))}
            </div>
            {hasMoreListings && (
              <div className="mt-8 flex justify-center">
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => setVisibleCount((c) => c + PAGE_BATCH_SIZE)}
                >
                  Load more ({filteredListings.length - visibleCount} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="animate-reveal-up">
      <HeroBanner onBrowseClick={() => navigate("/browse")} onPostClick={() => navigate("/post")} />

      <SearchFilterBar />
      <CategoryBar />

      <div className="flex items-center justify-between mb-4 text-left">
        <h2 className="font-heading font-bold text-lg sm:text-xl text-brand-navy">
          Fresh Campus Recommendations
        </h2>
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
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {visibleListings.slice(0, 4).map((listing) => (
              <ListingCard key={listing.id} listing={listing} onSelectListing={openItem} />
            ))}

            <InFeedSellBanner onPostClick={() => navigate("/post")} />

            {visibleListings.slice(4).map((listing) => (
              <ListingCard key={listing.id} listing={listing} onSelectListing={openItem} />
            ))}
          </div>

          {hasMoreListings && (
            <div className="mt-8 flex justify-center">
              <Button
                variant="secondary"
                size="lg"
                onClick={() => setVisibleCount((c) => c + PAGE_BATCH_SIZE)}
              >
                Load more items ({filteredListings.length - visibleCount} remaining)
              </Button>
            </div>
          )}
        </>
      )}

      {!isLoading && forYouListings.length > 0 && (
        <section className="mt-10 text-left space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-orange shrink-0" aria-hidden="true" />
            <h2 className="font-heading font-bold text-base sm:text-lg text-brand-navy">
              For your branch &amp; year ({currentUser?.branch?.split(" ")[0] || "Campus"} ·{" "}
              {currentUser?.year || "Peers"})
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {forYouListings.map((listing) => (
              <ListingCard key={`foryou-${listing.id}`} listing={listing} onSelectListing={openItem} />
            ))}
          </div>
        </section>
      )}

      <div className="mt-8 p-4 sm:p-5 rounded-card bg-brand-navy text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border border-slate-700 shadow-card text-left">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-control bg-white/10 text-brand-orange flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-heading font-bold text-base text-white">
              UniMandi Official Store · SAC Counter
            </h3>
            <p className="text-xs text-slate-200 mt-0.5">
              Order drawing kits, lab manuals, calculators, or exam packs directly with QR counter pickup.
            </p>
          </div>
        </div>
        <Button onClick={() => navigate("/store")} variant="primary" size="md" className="shrink-0 w-full sm:w-auto">
          <span>Visit SAC Store</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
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
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-brand-navy flex items-center gap-2">
            <Heart className="w-7 h-7 text-brand-orange fill-brand-orange" />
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
          icon={<ShieldAlert className="w-7 h-7 text-brand-orange" />}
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
      <MerchantDashboard />
    </div>
  );
}

function AuthenticatedShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser, needsProfileSetup } = useAuth();
  const { isChatOpen, setIsChatOpen, dealRatingPrompt, setDealRatingPrompt } = useChat();
  const [reportListing, setReportListing] = useState(null);

  const isStoreMerchant =
    currentUser?.role === "merchant" || currentUser?.role === "admin" || currentUser?.id === "user_kampus_store";

  if (needsProfileSetup || !currentUser?.isProfileComplete) {
    return (
      <Suspense fallback={<div className="max-w-3xl mx-auto p-6"><ListingGridSkeleton count={2} /></div>}>
        <CompleteProfileScreen />
      </Suspense>
    );
  }

  const handleCloseChatDrawer = () => {
    setIsChatOpen(false);
    if (location.pathname.startsWith("/chats")) {
      navigate("/", { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-brand-canvas text-brand-navy">
      <Suspense fallback={null}>
        <ToastContainer onOpenChat={(chatId) => navigate(chatId ? `/chats/${chatId}` : "/chats")} />
      </Suspense>

      <Navbar
        onOpenPostModal={() => navigate("/post")}
        onOpenChatDrawer={() => {
          setIsChatOpen(true);
          navigate("/chats");
        }}
        onOpenProfileView={() => navigate("/profile")}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12">
        <Suspense fallback={<ListingGridSkeleton count={6} />}>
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
            <Route path="/saved" element={<SavedView />} />
            <Route
              path="/store"
              element={
                <div className="animate-reveal-up">
                  {isStoreMerchant ? <MerchantDashboard /> : <SacStoreView />}
                </div>
              }
            />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/merchant" element={<MerchantRoute isMerchant={isStoreMerchant} />} />
            <Route
              path="/store-login"
              element={
                isStoreMerchant ? (
                  <Navigate to="/merchant" replace />
                ) : (
                  <StoreLoginScreen onBackToStudentLogin={() => navigate("/")} />
                )
              }
            />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>

      <Suspense fallback={null}>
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

        <PwaInstallPrompt />
      </Suspense>

      <FloatingChatButton onOpenChat={() => setIsChatOpen(true)} />

      <MobileBottomNav
        onOpenPostModal={() => navigate("/post")}
      />

      <Footer />
    </div>
  );
}

export default function AuthenticatedApp() {
  return (
    <StoreProvider>
      <ListingsProvider>
        <ChatProvider>
          <AuthenticatedShell />
        </ChatProvider>
      </ListingsProvider>
    </StoreProvider>
  );
}
