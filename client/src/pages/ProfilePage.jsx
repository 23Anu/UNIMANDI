import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck, GraduationCap, Star } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ProfileView } from "../components/profile/ProfileView";
import { Avatar, Badge, Button, Card, EmptyState, Skeleton } from "../components/ui";
import { userApi } from "../services/api";

export function ProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  const isOwnProfile = !id || id === currentUser?.id;

  const peerQuery = useQuery({
    queryKey: ["user", id],
    queryFn: () => userApi.getProfile(id),
    enabled: !isOwnProfile && Boolean(id),
    retry: 1,
  });

  if (isOwnProfile) {
    return <ProfileView onNavigateMyListings={() => navigate("/mylistings")} />;
  }

  if (peerQuery.isLoading) {
    return (
      <div className="max-w-2xl mx-auto py-4 space-y-4">
        <Skeleton className="h-11 w-28" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  const peer = peerQuery.data?.user || (peerQuery.data?.id ? peerQuery.data : null);
  if (!peer || peerQuery.isError) {
    return (
      <div className="py-8">
        <EmptyState
          isError={peerQuery.isError}
          title="Could not load student profile"
          message={peerQuery.error?.message || "Profile unavailable."}
          actionText="Back to Feed"
          onAction={() => navigate("/")}
        />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-4 space-y-4 text-left animate-reveal-up">
      <Button variant="secondary" size="sm" onClick={() => navigate(-1)}>
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </Button>

      <Card padding="lg" className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar src={peer.avatar} name={peer.name} size="xl" />
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-heading font-bold text-xl text-brand-navy">{peer.name}</h1>
              {peer.isVerified && (
                <Badge variant="success">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified Student
                </Badge>
              )}
            </div>
            <p className="text-sm text-slate-600 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-brand-orange" />
              <span>
                {peer.branch || "Campus Student"} • {peer.year || "Active"}
              </span>
            </p>
            <div className="flex items-center gap-1.5 text-sm font-bold text-brand-navy">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
              <span>{peer.trustScore || "5.0"} Campus Trust</span>
              {peer.dealsCount != null && (
                <span className="text-slate-500 font-normal">• {peer.dealsCount} deals completed</span>
              )}
            </div>
          </div>
        </div>

        {peer.contactUnlocked ? (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
            <p className="font-bold">Contact &amp; Pickup Details (Deal Locked)</p>
            {peer.phone && <p>Phone: <strong>{peer.phone}</strong></p>}
            {peer.hostel && <p>Hostel / Block: <strong>{peer.hostel}</strong></p>}
            {peer.pickupLocation && <p>Preferred Meetup: <strong>{peer.pickupLocation}</strong></p>}
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
            Phone number and hostel room/address details stay hidden until both buyer and seller lock a deal.
          </div>
        )}
      </Card>

      {Array.isArray(peer.ratingsReceived) && peer.ratingsReceived.length > 0 && (
        <Card padding="lg" className="space-y-3">
          <h2 className="font-heading font-bold text-base text-brand-navy">
            Campus Reviews ({peer.ratingsReceived.length})
          </h2>
          <div className="space-y-2.5">
            {peer.ratingsReceived.map((rev) => (
              <div key={rev.id} className="p-3 rounded-xl bg-brand-canvas border border-slate-200 text-xs space-y-1">
                <div className="flex items-center justify-between font-bold text-brand-navy">
                  <span>{rev.fromUser?.name || "Student"}</span>
                  <span className="inline-flex items-center gap-1 text-warning-dark">
                    <Star className="w-3.5 h-3.5 fill-warning text-warning" aria-hidden="true" />
                    <span>{rev.rating}</span>
                  </span>
                </div>
                {rev.comment && <p className="text-slate-600">{rev.comment}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
