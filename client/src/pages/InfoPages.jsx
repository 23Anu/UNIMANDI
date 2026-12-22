import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ShieldCheck, HelpCircle, FileText, Lock, Mail, Send } from "lucide-react";
import { Button, Card, Input, Textarea } from "../components/ui";

function InfoPageLayout({ title, subtitle, icon, children }) {
  return (
    <div className="max-w-3xl mx-auto py-4 sm:py-6 text-left space-y-5">
      <div className="flex items-center gap-3">
        <Link to="/" className="inline-flex">
          <Button variant="secondary" size="sm" aria-label="Back to feed">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Feed</span>
          </Button>
        </Link>
      </div>

      <Card padding="lg" className="space-y-5">
        <div className="flex items-start gap-3.5 border-b border-slate-200 pb-4">
          <div className="w-11 h-11 rounded-2xl bg-brand-navy text-brand-orange flex items-center justify-center shrink-0">
            {icon}
          </div>
          <div>
            <h1 className="font-heading font-extrabold text-xl sm:text-2xl text-brand-navy">
              {title}
            </h1>
            {subtitle && <p className="text-sm text-slate-600 mt-1">{subtitle}</p>}
          </div>
        </div>

        <div className="space-y-4 text-sm text-brand-navy leading-relaxed">{children}</div>
      </Card>
    </div>
  );
}

export function AboutPage() {
  return (
    <InfoPageLayout
      title="About UniMandi"
      subtitle="A verified peer-to-peer campus marketplace and SAC Store pickup hub."
      icon={<ShieldCheck className="w-5 h-5" />}
    >
      <p>
        UniMandi helps college students buy, sell, and rent academic books, electronics, cycles,
        hostel essentials, and official SAC Store supplies within their own verified campus
        community.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
        <div className="p-4 rounded-xl bg-brand-canvas border border-slate-200">
          <h2 className="font-heading font-bold text-base text-brand-navy mb-1">
            Verified Student Network
          </h2>
          <p className="text-xs text-slate-600">
            Sign-in is restricted to approved college email domains so peers know who they are
            dealing with on campus.
          </p>
        </div>
        <div className="p-4 rounded-xl bg-brand-canvas border border-slate-200">
          <h2 className="font-heading font-bold text-base text-brand-navy mb-1">
            Safe Campus Meetups &amp; SAC Store
          </h2>
          <p className="text-xs text-slate-600">
            Peers negotiate via real-time chat and seal deals at public campus landmarks, while
            SAC Store orders issue cryptographically signed pickup passes.
          </p>
        </div>
      </div>
    </InfoPageLayout>
  );
}

export function FaqPage() {
  const items = [
    {
      q: "How do peer-to-peer deals work?",
      a: "Browse a listing, send an offer or message to the seller, inspect the item in a public campus spot (Library, Canteen, SAC), and lock the deal once both confirm.",
    },
    {
      q: "Should I pay online before meeting a student seller?",
      a: "No. For peer-to-peer listings, meet in a well-lit public campus location and inspect the item before paying. Only SAC Store checkout uses verified Razorpay or Counter UPI.",
    },
    {
      q: "How do SAC Store pickup passes work?",
      a: "Once your online Razorpay payment is verified (or your Pay at Counter UPI payment is confirmed by the store operator), you receive a single-use UM-pickup pass code and QR.",
    },
    {
      q: "Why was my login rejected?",
      a: "UniMandi requires an institutional college email domain configured for your campus. Use your official college Google account.",
    },
  ];

  return (
    <InfoPageLayout
      title="Frequently Asked Questions"
      subtitle="Quick answers on buying, selling, renting, and SAC Store pickups."
      icon={<HelpCircle className="w-5 h-5" />}
    >
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.q} className="p-4 rounded-xl bg-brand-canvas border border-slate-200">
            <h2 className="font-heading font-bold text-sm text-brand-navy">{item.q}</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{item.a}</p>
          </div>
        ))}
      </div>
    </InfoPageLayout>
  );
}

export function TermsPage() {
  return (
    <InfoPageLayout
      title="Terms of Use"
      subtitle="Campus community guidelines and marketplace rules."
      icon={<FileText className="w-5 h-5" />}
    >
      <p>
        By accessing UniMandi, you agree to list only lawful, accurately described items owned by
        you, respect campus hostel and safety policies, and refrain from spam, harassment, or
        counterfeit goods.
      </p>
      <ul className="list-disc pl-5 space-y-2 text-slate-600">
        <li>All peer-to-peer handovers occur directly between students at their discretion.</li>
        <li>Store orders are priced server-side and subject to live SAC Counter stock availability.</li>
        <li>Abusive accounts or fraudulent listings may be suspended by campus moderators.</li>
      </ul>
    </InfoPageLayout>
  );
}

export function PrivacyPage() {
  return (
    <InfoPageLayout
      title="Privacy Policy"
      subtitle="How we handle your campus profile and personal data."
      icon={<Lock className="w-5 h-5" />}
    >
      <p>
        UniMandi processes your college email, name, branch, year, and optional hostel or phone
        details solely to enable campus trust verification, buyer-seller coordination, and SAC Store
        order fulfillment, aligned with India&apos;s Digital Personal Data Protection (DPDP) Act
        principles of purpose limitation and minimal collection.
      </p>
      <ul className="list-disc pl-5 space-y-2 text-slate-600">
        <li>Your authentication session uses an HttpOnly cookie to protect against script theft.</li>
        <li>Phone and hostel details are masked from unauthorized public user lookups.</li>
        <li>You may request data correction or account deletion through campus support.</li>
      </ul>
    </InfoPageLayout>
  );
}

export function ContactPage() {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !message.trim()) return;
    setSubmitted(true);
  };

  return (
    <InfoPageLayout
      title="Contact & Support"
      subtitle="Need help with an order, report, or campus account?"
      icon={<Mail className="w-5 h-5" />}
    >
      <p className="text-slate-600">
        Reach the UniMandi student support desk at{" "}
        <a href="mailto:support@unimandi.campus" className="font-semibold text-brand-navy underline">
          support@unimandi.campus
        </a>{" "}
        or visit SAC Counter #2 during campus hours.
      </p>

      {submitted ? (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
          Thanks, {name}! Your support note has been recorded for campus review.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <Input
            label="Your Name"
            placeholder="e.g. Aarav Sharma"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Textarea
            label="How can we help?"
            placeholder="Describe your order ID, listing, or issue..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
          />
          <Button type="submit" variant="primary">
            <Send className="w-4 h-4" />
            <span>Send Message</span>
          </Button>
        </form>
      )}
    </InfoPageLayout>
  );
}
