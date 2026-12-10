import React, { useState } from "react";
import { Navigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShieldAlert,
  EyeOff,
  Eye,
  Ban,
  CheckCircle2,
  History,
  Search,
  RefreshCw,
  KeyRound,
  Eye as EyeIcon,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { adminApi } from "../services/api";
import { Badge, Button, Card, EmptyState, Input, Modal, Skeleton, Tabs } from "../components/ui";

const REPORT_STATUS_VARIANTS = {
  "Pending Review": "warning",
  Reviewed: "info",
  "Action Taken": "success",
  Dismissed: "neutral",
};

export function AdminPage() {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState("reports");
  const [reportFilter, setReportFilter] = useState("All");
  const [listingSearch, setListingSearch] = useState("");
  const [busyId, setBusyId] = useState("");
  const [actionError, setActionError] = useState("");
  const [historyUserId, setHistoryUserId] = useState(null);
  const [storeNewPasscode, setStoreNewPasscode] = useState("");
  const [showStorePasscode, setShowStorePasscode] = useState(false);
  const [storePassMsg, setStorePassMsg] = useState("");
  const [storePassSaving, setStorePassSaving] = useState(false);

  const isAdmin = currentUser?.role === "admin";

  const statsQuery = useQuery({
    queryKey: ["admin", "stats"],
    queryFn: () => adminApi.getStats(),
    enabled: isAdmin,
  });

  const reportsQuery = useQuery({
    queryKey: ["admin", "reports", reportFilter],
    queryFn: () => adminApi.getReports(reportFilter),
    enabled: isAdmin && activeTab === "reports",
  });

  const listingsQuery = useQuery({
    queryKey: ["admin", "listings", listingSearch],
    queryFn: () => adminApi.getListings(listingSearch.trim() || undefined),
    enabled: isAdmin && activeTab === "listings",
  });

  const usersQuery = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => adminApi.getUsers(),
    enabled: isAdmin && activeTab === "users",
  });

  const historyQuery = useQuery({
    queryKey: ["admin", "user-history", historyUserId],
    queryFn: () => adminApi.getUserHistory(historyUserId),
    enabled: isAdmin && Boolean(historyUserId),
  });

  if (!currentUser || !isAdmin) {
    return <Navigate to="/" replace />;
  }

  const refreshAdmin = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
    void queryClient.invalidateQueries({ queryKey: ["listings"] });
  };

  const handleReportStatus = async (reportId, status) => {
    setActionError("");
    setBusyId(reportId);
    try {
      await adminApi.updateReport(reportId, { status });
      refreshAdmin();
    } catch (err) {
      setActionError(err.message || "Failed to update report.");
    } finally {
      setBusyId("");
    }
  };

  const handleToggleListingHidden = async (listing) => {
    setActionError("");
    const nextHidden = !listing.isHidden;
    const reason = nextHidden
      ? window.prompt("Reason for hiding listing:", "Violates campus marketplace policy")
      : "";
    if (nextHidden && reason === null) return;

    setBusyId(listing.id);
    try {
      await adminApi.setListingVisibility(listing.id, {
        isHidden: nextHidden,
        reason: reason || undefined,
      });
      refreshAdmin();
    } catch (err) {
      setActionError(err.message || "Failed to update listing visibility.");
    } finally {
      setBusyId("");
    }
  };

  const handleToggleBanUser = async (user) => {
    setActionError("");
    const nextBanned = !user.isBanned;
    const reason = nextBanned
      ? window.prompt(`Reason for suspending ${user.name}:`, "Repeated safety policy violations")
      : "";
    if (nextBanned && reason === null) return;

    setBusyId(user.id);
    try {
      await adminApi.banUser(user.id, {
        isBanned: nextBanned,
        reason: reason || undefined,
      });
      refreshAdmin();
    } catch (err) {
      setActionError(err.message || "Failed to update user status.");
    } finally {
      setBusyId("");
    }
  };

  const handleResetStorePasscode = async (e) => {
    e.preventDefault();
    setActionError("");
    setStorePassMsg("");
    if (storeNewPasscode.trim().length < 16) {
      setActionError("SAC Store passcode must be at least 16 characters.");
      return;
    }
    setStorePassSaving(true);
    try {
      const res = await adminApi.resetStorePasscode(storeNewPasscode.trim());
      setStorePassMsg(res?.message || "SAC Store operator passcode has been reset.");
      setStoreNewPasscode("");
    } catch (err) {
      setActionError(err.message || "Could not reset store passcode.");
    } finally {
      setStorePassSaving(false);
    }
  };

  const generateStrongPasscode = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@%&*";
    const arr = new Uint8Array(20);
    window.crypto.getRandomValues(arr);
    setStoreNewPasscode(Array.from(arr, (b) => chars[b % chars.length]).join(""));
    setShowStorePasscode(true);
  };

  const stats = statsQuery.data?.stats || {};
  const reports = reportsQuery.data?.reports || [];
  const moderatedListings = listingsQuery.data?.listings || [];
  const usersList = usersQuery.data?.users || [];

  return (
    <div className="space-y-6 text-left animate-reveal-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF8A2A] uppercase tracking-wider mb-1">
            <ShieldAlert className="w-4 h-4" />
            <span>Campus Safety Moderation</span>
          </div>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-[#1B2A47]">
            UniMandi Admin Panel
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Review student reports, hide policy-violating posts, and suspend abusive accounts.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={refreshAdmin}>
          <RefreshCw className="w-4 h-4" />
          <span>Refresh Data</span>
        </Button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold"
        >
          {actionError}
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card padding="md">
          <p className="text-[11px] font-bold uppercase text-slate-500">Pending Reports</p>
          <p className="font-heading font-black text-2xl text-[#1B2A47] mt-1">
            {statsQuery.isLoading ? "…" : stats.pendingReports ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{stats.totalReports ?? 0} total reports</p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-bold uppercase text-slate-500">Active Listings</p>
          <p className="font-heading font-black text-2xl text-[#1B2A47] mt-1">
            {statsQuery.isLoading ? "…" : stats.totalListings ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {stats.hiddenListings ?? 0} hidden • {stats.expiredListings ?? 0} expired
          </p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-bold uppercase text-slate-500">Registered Students</p>
          <p className="font-heading font-black text-2xl text-[#1B2A47] mt-1">
            {statsQuery.isLoading ? "…" : stats.totalUsers ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{stats.bannedUsers ?? 0} suspended</p>
        </Card>
        <Card padding="md">
          <p className="text-[11px] font-bold uppercase text-slate-500">SAC Store Orders</p>
          <p className="font-heading font-black text-2xl text-[#1B2A47] mt-1">
            {statsQuery.isLoading ? "…" : stats.storeOrders ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Campus store transactions</p>
        </Card>
      </div>

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "reports", label: "Reports Queue", badge: stats.pendingReports ?? 0 },
          { id: "listings", label: "Listings", badge: stats.totalListings ?? 0 },
          { id: "users", label: "Users", badge: stats.totalUsers ?? 0 },
        ]}
      />

      {activeTab === "reports" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {["All", "Pending Review", "Reviewed", "Action Taken", "Dismissed"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setReportFilter(st)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  reportFilter === st
                    ? "bg-[#1B2A47] text-white border-[#1B2A47]"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {reportsQuery.isLoading ? (
            <Skeleton className="h-40 w-full rounded-2xl" />
          ) : reports.length === 0 ? (
            <EmptyState
              title="No reports in this queue"
              message="Reported listings, messages, or users will appear here for review."
            />
          ) : (
            <div className="space-y-3">
              {reports.map((rep) => (
                <Card key={rep.id} padding="md" className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant={REPORT_STATUS_VARIANTS[rep.status] || "neutral"}>
                          {rep.status}
                        </Badge>
                        <span className="text-xs font-bold uppercase text-slate-500">
                          {rep.targetType} • {rep.targetId}
                        </span>
                      </div>
                      <h3 className="font-heading font-bold text-sm text-[#1B2A47]">
                        {rep.reason}
                      </h3>
                      <p className="text-xs text-slate-600">
                        Reported by <strong>{rep.reporterName}</strong>
                        {rep.targetListingTitle && (
                          <> • Listing: <strong>{rep.targetListingTitle}</strong></>
                        )}
                        {rep.targetUserName && (
                          <> • Seller/User: <strong>{rep.targetUserName}</strong></>
                        )}
                      </p>
                      {rep.description && (
                        <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-200 mt-1">
                          {rep.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {["Reviewed", "Action Taken", "Dismissed"].map((nextStatus) => (
                        <Button
                          key={nextStatus}
                          size="sm"
                          variant={rep.status === nextStatus ? "primary" : "secondary"}
                          disabled={busyId === rep.id}
                          onClick={() => handleReportStatus(rep.id, nextStatus)}
                        >
                          {nextStatus}
                        </Button>
                      ))}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "listings" && (
        <div className="space-y-4">
          <div className="max-w-md flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <Input
              value={listingSearch}
              onChange={(e) => setListingSearch(e.target.value)}
              placeholder="Search listings by title, category, or location..."
            />
          </div>

          {listingsQuery.isLoading ? (
            <Skeleton className="h-40 w-full rounded-2xl" />
          ) : moderatedListings.length === 0 ? (
            <EmptyState title="No listings matched" message="Try another search keyword." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {moderatedListings.map((item) => (
                <Card key={item.id} padding="md" className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge variant={item.isHidden ? "danger" : item.isExpired ? "warning" : "success"}>
                        {item.isHidden ? "Hidden" : item.isExpired ? "Expired" : item.status}
                      </Badge>
                      <span className="text-xs text-slate-500">₹{item.price}</span>
                    </div>
                    <h3 className="font-heading font-bold text-sm text-[#1B2A47] truncate">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      By {item.seller?.name || item.userId} • {item.category}
                    </p>
                    {item.hiddenReason && (
                      <p className="text-[11px] text-rose-700 font-medium">
                        Reason: {item.hiddenReason}
                      </p>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant={item.isHidden ? "secondary" : "danger"}
                    disabled={busyId === item.id}
                    onClick={() => handleToggleListingHidden(item)}
                  >
                    {item.isHidden ? (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide</span>
                      </>
                    )}
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "users" && (
        <div className="space-y-4">
          <Card padding="md" className="space-y-3 border-orange-200 bg-orange-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#FF8A2A]" />
                <h2 className="font-heading font-bold text-sm text-[#1B2A47]">
                  SAC Store Operator Passcode Reset
                </h2>
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={generateStrongPasscode}>
                Generate 20-char Passcode
              </Button>
            </div>
            <p className="text-xs text-slate-600">
              Set a new passcode (min 16 characters) for <strong>/store-login</strong> if an operator forgets it or needs rotation. Copy it safely before saving.
            </p>
            <form onSubmit={handleResetStorePasscode} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Input
                  type={showStorePasscode ? "text" : "password"}
                  value={storeNewPasscode}
                  onChange={(e) => setStoreNewPasscode(e.target.value)}
                  placeholder="Enter new 16+ char SAC Store passcode"
                  minLength={16}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowStorePasscode((v) => !v)}
                  aria-label="Toggle passcode visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 min-h-[36px] px-2 text-xs text-slate-500 hover:text-[#1B2A47]"
                >
                  <EyeIcon className="w-4 h-4" />
                </button>
              </div>
              <Button type="submit" variant="primary" isLoading={storePassSaving}>
                Update Store Passcode
              </Button>
            </form>
            {storePassMsg && (
              <p className="text-xs font-semibold text-emerald-700">{storePassMsg}</p>
            )}
          </Card>

          <div className="space-y-3">
          {usersQuery.isLoading ? (
            <Skeleton className="h-40 w-full rounded-2xl" />
          ) : (
            usersList.map((u) => (
              <Card
                key={u.id}
                padding="md"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-heading font-bold text-sm text-[#1B2A47]">{u.name}</span>
                    <Badge variant={u.role === "admin" ? "info" : "neutral"}>{u.role}</Badge>
                    {u.isBanned ? (
                      <Badge variant="danger">Suspended</Badge>
                    ) : (
                      <Badge variant="success">Active</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    {u.email} • {u.branch || "Campus"} • Trust ★ {u.trustScore ?? 5}
                  </p>
                  {u.isBanned && u.bannedReason && (
                    <p className="text-[11px] text-rose-700 font-medium">Reason: {u.bannedReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setHistoryUserId(u.id)}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>History</span>
                  </Button>
                  {u.id !== currentUser.id && u.role !== "admin" && (
                    <Button
                      size="sm"
                      variant={u.isBanned ? "secondary" : "danger"}
                      disabled={busyId === u.id}
                      onClick={() => handleToggleBanUser(u)}
                    >
                      {u.isBanned ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Unban</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          <span>Ban</span>
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
          </div>
        </div>
      )}

      <Modal
        isOpen={Boolean(historyUserId)}
        onClose={() => setHistoryUserId(null)}
        title={historyQuery.data?.user ? `History: ${historyQuery.data.user.name}` : "User History"}
        size="lg"
      >
        {historyQuery.isLoading ? (
          <Skeleton className="h-32 w-full rounded-xl" />
        ) : historyQuery.data ? (
          <div className="space-y-4 text-xs text-left">
            <div className="grid grid-cols-3 gap-2">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 font-bold uppercase text-[10px]">Listings</p>
                <p className="font-heading font-black text-lg text-[#1B2A47]">
                  {historyQuery.data.listings?.length || 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 font-bold uppercase text-[10px]">Reports Against</p>
                <p className="font-heading font-black text-lg text-rose-700">
                  {historyQuery.data.reportsAgainst?.length || 0}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500 font-bold uppercase text-[10px]">Peer Reviews</p>
                <p className="font-heading font-black text-lg text-[#1B2A47]">
                  {historyQuery.data.ratings?.length || 0}
                </p>
              </div>
            </div>

            {historyQuery.data.reportsAgainst?.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="font-bold text-[#1B2A47]">Reports Against User</h4>
                {historyQuery.data.reportsAgainst.map((r) => (
                  <div key={r.id} className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                    <p className="font-bold text-rose-800">{r.reason} ({r.status})</p>
                    {r.description && <p className="text-rose-700">{r.description}</p>}
                  </div>
                ))}
              </div>
            )}

            {historyQuery.data.listings?.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="font-bold text-[#1B2A47]">Posted Listings</h4>
                {historyQuery.data.listings.map((l) => (
                  <div key={l.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between">
                    <span className="font-semibold text-[#1B2A47]">{l.title}</span>
                    <span className="text-slate-500">₹{l.price} • {l.isHidden ? "Hidden" : l.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Could not load user history.</p>
        )}
      </Modal>
    </div>
  );
}
