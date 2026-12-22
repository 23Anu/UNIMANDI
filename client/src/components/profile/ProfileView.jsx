import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ShieldCheck,
  Star,
  CheckCircle2,
  GraduationCap,
  Mail,
  Phone,
  Edit2,
  Save,
  Sparkles,
  Building,
  MapPin,
  FileBadge,
  LogOut,
  Home,
  Check,
  Navigation,
  CreditCard,
  QrCode,
  Trash2,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useStore } from "../../context/StoreContext";
import { Avatar, Badge, Button, VerifiedBadge } from "../ui";
import { PickupPassModal } from "../store/PickupPassModal";
import { MyListingsTabs } from "./MyListingsTabs";
import { userApi, safetyApi } from "../../services/api";
import { BRANCHES, YEARS, RESIDENCE_TYPES, INDIAN_STATES } from "../../data/seedListings";

const SEMESTERS = [
  "1st Semester", "2nd Semester", "3rd Semester", "4th Semester",
  "5th Semester", "6th Semester", "7th Semester", "8th Semester"
];

const PREFERRED_MEETUPS = [
  "Central Library / SAC Hub",
  "Hostel Lobby / Main Gate",
  "Main Campus Canteen",
  "Direct PG / Doorstep Pickup",
  "Campus Metro Station / Gate 1"
];

export const ProfileView = ({ onNavigateMyListings }) => {
  const navigate = useNavigate();
  const { currentUser, updateProfile, verifyCollegeEmail, logout, deleteAccountAndData } = useAuth();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const { studentOrders, activePickupPass, setActivePickupPass } = useStore();

  const blockedQuery = useQuery({
    queryKey: ["safety", "blocks", currentUser?.id],
    queryFn: () => safetyApi.getBlockedUsers(),
    enabled: Boolean(currentUser?.id),
  });
  const blockedUsersList = blockedQuery.data?.blockedUsers || [];

  const ratingsQuery = useQuery({
    queryKey: ["user", "ratings", currentUser?.id],
    queryFn: () => userApi.getRatings(currentUser.id),
    enabled: Boolean(currentUser?.id),
    staleTime: 60_000,
  });
  const reviewsReceived = ratingsQuery.data?.ratings || [];

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(currentUser?.name || "");
  const [college, setCollege] = useState(currentUser?.college || "");
  const [rollNo, setRollNo] = useState(currentUser?.rollNo || "");
  const [branch, setBranch] = useState(currentUser?.branch || "");
  const [year, setYear] = useState(currentUser?.year || "");
  const [semester, setSemester] = useState(currentUser?.semester || "");
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Real-world address states
  const [addressType, setAddressType] = useState(currentUser?.addressType || RESIDENCE_TYPES[0]);
  const [roomNo, setRoomNo] = useState(currentUser?.roomNo || "");
  const [buildingName, setBuildingName] = useState(currentUser?.buildingName || currentUser?.hostel || "");
  const [streetArea, setStreetArea] = useState(currentUser?.streetArea || "");
  const [landmark, setLandmark] = useState(currentUser?.landmark || "");
  const [city, setCity] = useState(currentUser?.city || "");
  const [state, setState] = useState(currentUser?.state || "");
  const [pincode, setPincode] = useState(currentUser?.pincode || "");
  const [pickupLocation, setPickupLocation] = useState(currentUser?.pickupLocation || PREFERRED_MEETUPS[0]);
  const [phone, setPhone] = useState(currentUser?.phone || "");

  // Email verification input state
  const [collegeEmailInput, setCollegeEmailInput] = useState(currentUser?.email || "");
  const [verificationFeedback, setVerificationFeedback] = useState(null);

  const getFormattedAddress = () => {
    const parts = [
      roomNo.trim(),
      buildingName.trim(),
      streetArea.trim(),
      landmark.trim() ? `Near ${landmark.trim()}` : null,
      city.trim(),
      state.trim() ? `${state.trim()} - ${pincode.trim()}` : pincode.trim(),
    ].filter(Boolean);
    return parts.join(", ");
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    const fullFormatted = getFormattedAddress();
    updateProfile({
      name,
      college,
      rollNo,
      branch,
      year,
      semester,
      addressType,
      roomNo,
      buildingName,
      streetArea,
      landmark,
      city,
      state,
      pincode,
      pickupLocation,
      fullAddress: fullFormatted,
      hostel: buildingName,
      phone,
      isAddressVerified: true,
    });
    setIsEditing(false);
  };

  const handleVerifyEmail = (e) => {
    e.preventDefault();
    const res = verifyCollegeEmail(collegeEmailInput);
    setVerificationFeedback(res);
    setTimeout(() => {
      setVerificationFeedback(null);
    }, 4000);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 text-left animate-reveal-up pb-12">

      {/* Profile Header Card */}
      <div className="bg-white rounded-card p-6 sm:p-8 border border-slate-200 shadow-card">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <Avatar src={currentUser.avatar} name={currentUser.name} size="xl" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display font-extrabold text-2xl text-brand-navy">
                  {currentUser.name}
                </h1>
                <VerifiedBadge isVerified={currentUser.isVerified} />
              </div>

              <p className="text-sm text-slate-600 flex items-center gap-1.5 mt-1">
                <GraduationCap className="w-4 h-4 text-brand-orange" />
                <span>{currentUser.branch} • {currentUser.year} ({currentUser.semester || "4th Sem"})</span>
              </p>

              <div className="flex items-center gap-3 text-xs text-slate-500 mt-1 flex-wrap">
                <span className="flex items-center gap-1 font-medium">
                  <Building className="w-3.5 h-3.5 text-slate-400" />
                  <span>{currentUser.college || "National Institute of Technology"}</span>
                </span>
                {currentUser.rollNo && (
                  <span className="font-mono font-bold text-brand-navy bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                    ID: {currentUser.rollNo}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsEditing(!isEditing)}
              className="font-bold"
            >
              <Edit2 className="w-3.5 h-3.5 text-brand-orange" />
              <span>{isEditing ? "Cancel" : "Edit Profile"}</span>
            </Button>

            <Button
              variant="dangerSoft"
              size="sm"
              onClick={logout}
              title="Log Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </Button>
          </div>
        </div>

        {/* Edit Form */}
        {isEditing && (
          <form onSubmit={handleSaveProfile} className="mt-6 pt-6 border-t border-slate-100 space-y-4 text-xs animate-reveal-up">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-slate-600 text-xs mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy font-medium"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 text-xs mb-1">Roll Number / Student ID</label>
                <input
                  type="text"
                  required
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy font-mono font-bold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 text-xs mb-1">Academic Branch</label>
                <select
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                >
                  {BRANCHES.filter((b) => b !== "All Branches").map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 text-xs mb-1">Current Year</label>
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                >
                  {YEARS.filter((y) => y !== "All Years").map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Address Edit Block */}
            <div className="pt-3 border-t border-slate-200/80 space-y-3">
              <div className="flex items-center gap-1.5 font-bold text-brand-navy">
                <MapPin className="w-4 h-4 text-brand-navy" aria-hidden="true" />
                <span>Residence &amp; Delivery Address</span>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 text-xs mb-1">Residence Type</label>
                <select
                  value={addressType}
                  onChange={(e) => setAddressType(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy font-medium"
                >
                  {RESIDENCE_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 text-xs mb-1">Room / Flat / House No.</label>
                  <input
                    type="text"
                    required
                    value={roomNo}
                    onChange={(e) => setRoomNo(e.target.value)}
                    placeholder="e.g. Room 204"
                    className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 text-xs mb-1">Building / Hostel / PG Name</label>
                  <input
                    type="text"
                    required
                    value={buildingName}
                    onChange={(e) => setBuildingName(e.target.value)}
                    placeholder="e.g. Hostel Block 4"
                    className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 text-xs mb-1">Street / Area / Sector</label>
                  <input
                    type="text"
                    required
                    value={streetArea}
                    onChange={(e) => setStreetArea(e.target.value)}
                    placeholder="e.g. South Campus Lane"
                    className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 text-xs mb-1">Landmark (Optional)</label>
                  <input
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    placeholder="e.g. Opposite Central Mess"
                    className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 text-xs mb-1">City</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 text-xs mb-1">State</label>
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 text-xs mb-1">Pincode</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))}
                    className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 text-xs mb-1">Preferred Meetup Spot</label>
                <select
                  value={pickupLocation}
                  onChange={(e) => setPickupLocation(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-control text-brand-navy"
                >
                  {PREFERRED_MEETUPS.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <Button type="submit" variant="primary" size="sm" className="px-5 font-bold">
                <Save className="w-3.5 h-3.5" />
                <span>Save Profile Changes</span>
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Real-World Residence & Delivery Address Summary Card */}
      <div className="bg-white rounded-card p-6 border border-slate-200 shadow-card">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h3 className="font-heading font-bold text-base text-brand-navy flex items-center gap-2">
            <MapPin className="w-4 h-4 text-brand-navy" aria-hidden="true" />
            <span>Residence &amp; Meetup Preferences</span>
          </h3>
          {currentUser.fullAddress && (
            <Badge variant="success">
              <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
              <span>Address Saved</span>
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs mb-3">
          <div className="p-3.5 bg-slate-50 rounded-card border border-slate-200">
            <span className="text-xs font-semibold text-slate-500 block mb-1">Residence Type</span>
            <span className="font-bold text-brand-navy text-xs flex items-center gap-1.5">
              <Home className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>{currentUser.addressType || "Campus Hostel / Dorm"}</span>
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-card border border-slate-200 sm:col-span-2">
            <span className="text-xs font-semibold text-slate-500 block mb-1">Preferred Meetup Spot</span>
            <span className="font-bold text-brand-navy text-xs flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>{currentUser.pickupLocation || "Central Library / SAC Hub"}</span>
            </span>
          </div>
        </div>

        <div className="p-4 bg-slate-50 rounded-card border border-slate-200 text-xs">
          <span className="text-xs font-semibold text-slate-500 block mb-1">
            Registered Campus Address
          </span>
          <p className="font-semibold text-brand-navy text-sm leading-relaxed">
            {currentUser.fullAddress ||
              (currentUser.hostelName || currentUser.buildingName
                ? `${currentUser.roomNumber || currentUser.roomNo || ""} ${currentUser.hostelName || currentUser.buildingName}`.trim()
                : "Not added yet — click Edit Profile to set your hostel or pickup address.")}
          </p>
        </div>
      </div>


      {/* Trust & Dual Verification Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

        {/* College Email & Phone Verification */}
        <div className="bg-white rounded-card p-6 border border-slate-200 shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="w-5 h-5 text-success" aria-hidden="true" />
              <h3 className="font-heading font-bold text-base text-brand-navy">
                Identity &amp; Contact Verification
              </h3>
            </div>

            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Verified campus profiles get higher inquiries and trusted deal confirmations.
            </p>

            <div className="space-y-2.5">
              {/* College Email Badge */}
              <div className="p-3 rounded-card bg-success-light border border-success-border flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mail className="w-4 h-4 text-success-dark shrink-0" aria-hidden="true" />
                  <div className="truncate">
                    <span className="font-bold text-success-dark block truncate">
                      {currentUser.email || "student@campus.edu"}
                    </span>
                    <span className="text-xs text-success-dark">College Email Verified</span>
                  </div>
                </div>
                <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
              </div>

              {/* Phone Status */}
              <div className="p-3 rounded-card bg-brand-canvas border border-slate-200 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-bold text-brand-navy block">
                      {currentUser.phone || "Not added"}
                    </span>
                    <span className="text-xs text-slate-500">
                      {currentUser.phone ? "Kept private until deal is locked" : "Optional contact number"}
                    </span>
                  </div>
                </div>
                {currentUser.phone && (
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Trust Score & Deals */}
        <div className="bg-white rounded-card p-6 border border-slate-200 shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Star className="w-5 h-5 text-brand-orange fill-brand-orange" aria-hidden="true" />
              <h3 className="font-heading font-bold text-base text-brand-navy">
                Trust Score & Rating
              </h3>
            </div>

            <div className="flex items-baseline gap-3 my-3">
              <span className="font-heading font-extrabold text-4xl text-brand-navy">
                {currentUser.trustScore || "4.9"}
              </span>
              <div className="text-xs text-slate-500">
                <span className="block font-semibold text-brand-navy">Overall Rating (5.0 max)</span>
                <span>Based on completed campus handoffs</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Successful Deals:</span>
                <strong className="text-brand-navy">{currentUser.dealsCount || 12} transactions</strong>
              </div>
              <div className="flex justify-between">
                <span>Deal Confirmation Rate:</span>
                <strong className="text-success-dark">100% Verified Two-Sided</strong>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-200">
              <span className="block text-xs font-semibold text-slate-500 mb-1.5">
                Top Trust Badges Earned
              </span>
              <div className="flex flex-wrap gap-1.5">
                {["On time", "Item as described", "Helpful senior"].map((badge) => (
                  <span
                    key={badge}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 text-brand-navy text-xs font-semibold"
                  >
                    <Check className="w-3 h-3 text-success" aria-hidden="true" />
                    <span>{badge}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* Profile Purchases & QR Passes Section */}
      <div className="bg-white rounded-card p-6 border border-slate-200 shadow-card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading font-bold text-base text-brand-navy flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-brand-navy" aria-hidden="true" />
            <span>My Purchases &amp; QR Passes</span>
          </h3>
          <Badge variant="success">
            <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
            <span>{studentOrders?.length || 0} paid</span>
          </Badge>
        </div>

        {studentOrders && studentOrders.length > 0 ? (
          <div className="space-y-3">
            {studentOrders.slice(0, 4).map((order) => (
              <div key={order.id} className="p-4 rounded-card border border-slate-200 bg-slate-50/60">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-500">Order</span>
                      <Badge variant="success">{order.status || "Ready for Pickup"}</Badge>
                    </div>
                    <p className="font-bold text-brand-navy mt-1">
                      {order.items?.map((item) => item.name).join(", ") || "Campus item"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {order.placedAt ? new Date(order.placedAt).toLocaleDateString() : "Today"} · ₹{Number(order.totalAmount || 0).toLocaleString("en-IN")}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="navy"
                      size="sm"
                      onClick={() => setSelectedOrder(order)}
                      className="text-xs font-bold"
                    >
                      <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>View QR Pass</span>
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-5 rounded-card border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500 text-center">
            No successful purchases yet. Once you pay for an item, your QR pickup pass will appear here.
          </div>
        )}
      </div>

      {/* Reviews Received Section */}
      <div className="bg-white rounded-card p-6 border border-slate-200 shadow-card text-left">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading font-bold text-base text-brand-navy flex items-center gap-2">
            <Star className="w-4 h-4 text-warning fill-warning" aria-hidden="true" />
            <span>Peer Reviews Received ({reviewsReceived.length})</span>
          </h3>
        </div>
        {reviewsReceived.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {reviewsReceived.map((rev) => (
              <div key={rev.id} className="p-4 rounded-card border border-slate-200 bg-brand-canvas space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-brand-navy">
                    {rev.fromUser?.name || "Verified Peer"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-warning-dark">
                    <Star className="w-3.5 h-3.5 fill-warning text-warning" aria-hidden="true" />
                    {rev.rating}
                  </span>
                </div>
                {rev.comment && <p className="text-xs text-slate-600 leading-relaxed">{rev.comment}</p>}
                {Array.isArray(rev.tags) && rev.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {rev.tags.map((t) => (
                      <span key={t} className="px-2 py-0.5 rounded-md bg-slate-100 text-xs font-semibold text-brand-navy">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No reviews yet — complete a campus deal handshake to build verified peer reviews!
          </p>
        )}
      </div>

      {/* Active / Sold / Saved Tabs directly in Profile */}
      <MyListingsTabs
        onOpenPostModal={() => navigate("/post")}
        onSelectListing={(item) => navigate(`/item/${item.id}`)}
      />

      {/* Shortcut to My Listings */}
      <div className="p-6 rounded-3xl bg-slate-100/80 border border-slate-200 flex items-center justify-between">
        <div>
          <h4 className="font-heading font-bold text-base text-brand-navy">
            Want to see or manage your active items?
          </h4>
          <p className="text-xs text-slate-500">
            View active listings, mark items reserved, or check views.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={onNavigateMyListings}
          className="shrink-0"
        >
          Manage Listings
        </Button>
      </div>

      {/* Blocked Users & Account Data Deletion (DPDP Act) */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-card space-y-5 text-left">
        {blockedUsersList.length > 0 && (
          <div className="space-y-2 pb-4 border-b border-slate-100">
            <h4 className="font-heading font-bold text-sm text-brand-navy">
              Blocked Users ({blockedUsersList.length})
            </h4>
            <div className="space-y-2">
              {blockedUsersList.map((bu) => (
                <div
                  key={bu.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                >
                  <span className="font-semibold text-brand-navy">{bu.name}</span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={async () => {
                      await safetyApi.unblockUser(bu.id);
                      void blockedQuery.refetch();
                    }}
                  >
                    Unblock
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="font-heading font-bold text-base text-rose-800 flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              <span>Delete my account and data</span>
            </h4>
            <p className="text-xs text-slate-600 max-w-xl leading-relaxed">
              Permanently remove your profile, posted listings, wishlist, and notification settings in accordance with our Privacy Policy &amp; India DPDP Act rights.
            </p>
          </div>
          {!confirmDeleteOpen ? (
            <Button
              variant="dangerSoft"
              size="sm"
              onClick={() => setConfirmDeleteOpen(true)}
              className="font-bold shrink-0"
            >
              Delete Account
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={deletingAccount}
                onClick={() => setConfirmDeleteOpen(false)}
                className="bg-slate-100 text-slate-700"
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                isLoading={deletingAccount}
                onClick={async () => {
                  setDeleteError("");
                  setDeletingAccount(true);
                  try {
                    await deleteAccountAndData();
                  } catch (err) {
                    setDeleteError(err.message || "Failed to delete account.");
                    setDeletingAccount(false);
                  }
                }}
              >
                {deletingAccount ? "Deleting..." : "Confirm Permanent Delete"}
              </Button>
            </div>
          )}
        </div>
        {deleteError && <p className="text-xs text-rose-700 font-semibold">{deleteError}</p>}
      </div>

      {(selectedOrder || activePickupPass) && (
        <PickupPassModal
          isOpen={Boolean(selectedOrder || activePickupPass)}
          onClose={() => {
            setSelectedOrder(null);
            setActivePickupPass(null);
          }}
          order={selectedOrder || activePickupPass}
        />
      )}
    </div>
  );
};
