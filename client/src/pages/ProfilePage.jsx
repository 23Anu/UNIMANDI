import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck, GraduationCap, Star } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ProfileView } from "../components/profile/ProfileView";
import { Avatar, Badge, Button, Card, EmptyState, Skeleton } from "../components/ui";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export function ProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  const isOwnProfile = !id || id === currentUser?.id;

  const peerQuery = useQuery({
    queryKey: ["user", id],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/users/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Student profile not found");
      return res.json();
    },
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

  const peer = peerQuery.data?.user;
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
              <h1 className="font-heading font-bold text-xl text-[#1B2A47]">{peer.name}</h1>
              {peer.isVerified && (
                <Badge variant="success">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified Student
                </Badge>
              )}
            </div>
            <p className="text-sm text-slate-600 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-[#FF8A2A]" />
              <span>
                {peer.branch || "Campus Student"} • {peer.year || "Active"}
              </span>
            </p>
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#1B2A47]">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
              <span>{peer.trustScore || "5.0"} Campus Trust</span>
              {peer.dealsCount != null && (
                <span className="text-slate-500 font-normal">• {peer.dealsCount} deals completed</span>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
