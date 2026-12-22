import React, { useState } from "react";
import {
  GraduationCap,
  MapPin,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { BRANCHES, YEARS, RESIDENCE_TYPES } from "../../data/seedListings";
import { Button, Card, Input, Select } from "../ui";

const PREFERRED_MEETUPS = [
  "Central Library / SAC Hub",
  "Hostel Lobby / Main Gate",
  "Main Campus Canteen",
  "Academic Block Quad",
  "SAC Counter #2",
];

export const CompleteProfileScreen = () => {
  const { currentUser, completeFullProfile } = useAuth();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isDone, setIsDone] = useState(false);

  // Step 1: Branch + Year + Name
  const [name, setName] = useState(currentUser?.name || "");
  const [college, setCollege] = useState(
    currentUser?.college || "National Institute of Technology"
  );
  const [branch, setBranch] = useState(currentUser?.branch || BRANCHES[0]);
  const [year, setYear] = useState(currentUser?.year || YEARS[1] || "2nd Year");
  const [rollNo, setRollNo] = useState(currentUser?.rollNo || "");

  // Step 2: Hostel + Meetup Spot + Optional Private Phone
  const [addressType, setAddressType] = useState(
    currentUser?.addressType || RESIDENCE_TYPES[0]
  );
  const [buildingName, setBuildingName] = useState(
    currentUser?.buildingName || currentUser?.hostel || ""
  );
  const [pickupLocation, setPickupLocation] = useState(
    currentUser?.pickupLocation || PREFERRED_MEETUPS[0]
  );
  const [phone, setPhone] = useState(currentUser?.phone || "");

  const handleNext = (e) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    setStep(2);
  };

  const handleFinish = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const hostelText = buildingName.trim() || addressType;
      await completeFullProfile({
        name: name.trim(),
        college: college.trim() || "Campus University",
        rollNo: rollNo.trim() || undefined,
        branch,
        year,
        addressType,
        buildingName: hostelText,
        hostel: hostelText,
        pickupLocation,
        fullAddress: `${hostelText} (Meetup: ${pickupLocation})`,
        phone: phone.trim() || undefined,
      });
      setIsDone(true);
    } catch (err) {
      setError(err.message || "Could not save onboarding profile. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (isDone) {
    return (
      <div className="min-h-screen bg-brand-canvas flex items-center justify-center p-4">
        <Card padding="lg" className="max-w-md w-full text-center space-y-4">
          <div className="w-16 h-16 rounded-card bg-success-light text-success flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" aria-hidden="true" />
          </div>
          <h1 className="font-heading font-extrabold text-2xl text-brand-navy">
            You&apos;re All Set!
          </h1>
          <p className="text-sm text-slate-600">
            Loading your campus marketplace feed...
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-brand-canvas text-brand-navy flex flex-col justify-center px-4 py-8">
      <div className="max-w-lg w-full mx-auto space-y-5">
        {/* Progress Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-brand-navy">
            <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
            <span>Quick Campus Setup · Step {step} of 2</span>
          </div>

          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-brand-navy">
            {step === 1 ? "Tell peers your branch & year" : "Where do you prefer to meet?"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            {step === 1
              ? "We personalize relevant textbooks, calculators, and senior handoffs for your semester."
              : "Pick a convenient campus landmark for quick, safe handovers."}
          </p>

          {/* Progress Bar */}
          <div
            className="w-full h-2 rounded-full bg-slate-200 overflow-hidden"
            role="progressbar"
            aria-valuenow={step === 1 ? 50 : 100}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full bg-brand-orange transition-all duration-300 rounded-full"
              style={{ width: step === 1 ? "50%" : "100%" }}
            />
          </div>
        </div>

        <Card padding="lg" className="shadow-card-hover">
          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-control bg-danger-light border border-danger-border text-danger-dark text-xs font-medium"
            >
              {error}
            </div>
          )}

          {step === 1 ? (
            <form onSubmit={handleNext} className="space-y-4">
              <Input
                label="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                leftIcon={<GraduationCap className="w-4 h-4" />}
                required
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Select
                  label="Branch / Department"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  options={BRANCHES}
                />
                <Select
                  label="Year of Study"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  options={YEARS}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Input
                  label="College Name"
                  value={college}
                  onChange={(e) => setCollege(e.target.value)}
                  placeholder="National Institute of Technology"
                />
                <Input
                  label="Roll / Registration No. (Optional)"
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value)}
                  placeholder="e.g. 2024CS102"
                />
              </div>

              <Button type="submit" variant="primary" size="lg" className="w-full mt-2">
                <span>Continue to Meetup Spot</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </form>
          ) : (
            <form onSubmit={handleFinish} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Select
                  label="Campus Residence"
                  value={addressType}
                  onChange={(e) => setAddressType(e.target.value)}
                  options={RESIDENCE_TYPES}
                />
                <Input
                  label="Hostel Block / PG Name (Optional)"
                  value={buildingName}
                  onChange={(e) => setBuildingName(e.target.value)}
                  placeholder="e.g. Hostel Block 4"
                />
              </div>

              <Select
                label="Preferred Public Pickup Spot"
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                options={PREFERRED_MEETUPS}
                hint="Shown to peers as your suggested campus meetup landmark."
              />

              <Input
                label="Phone Number (Optional & Private)"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                leftIcon={<Lock className="w-4 h-4" />}
                hint="Never shared publicly — only used if you choose to lock a deal."
              />

              <div className="flex items-center gap-3 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={() => setStep(1)}
                  className="shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={submitting}
                  className="flex-1"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Finish &amp; Enter Marketplace</span>
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
};
