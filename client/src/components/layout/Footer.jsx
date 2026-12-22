import React from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, BookOpen, Sparkles, Heart } from "lucide-react";

export const Footer = () => {
  return (
    <footer className="mt-20 border-t border-slate-200 bg-white py-12 pb-24 md:pb-12 text-slate-600 text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 mb-8 text-left">
          <div>
            <div className="flex items-center gap-2.5 mb-2.5">
              <img
                src="/logo-96.webp"
                alt="UNIMANDI"
                width="32"
                height="32"
                loading="lazy"
                decoding="async"
                className="w-8 h-8 object-contain rounded-lg bg-white p-0.5 border border-slate-200"
              />
              <span className="font-heading font-extrabold text-lg text-brand-navy tracking-tight">
                UNI<span className="text-brand-orange">MANDI</span>
              </span>
            </div>
            <p className="text-xs font-semibold text-brand-navy mb-1.5">
              Buy • Sell • Rent • Connect
            </p>
            <p className="leading-relaxed text-slate-600 max-w-sm">
              Trust-verified campus rental &amp; resale mandi. Connecting juniors, seniors, and students across academic departments.
            </p>
          </div>

          <div>
            <h4 className="font-semibold text-brand-navy uppercase tracking-wider text-xs mb-3">
              Campus Trust &amp; Safety
            </h4>
            <ul className="space-y-2 text-slate-600">
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-success shrink-0" />
                <span>College Email Verification</span>
              </li>
              <li className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-brand-orange shrink-0" />
                <span>Two-Sided Deal Confirmation</span>
              </li>
              <li className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-brand-navy shrink-0" />
                <span>5-Star Post-Deal Trust Ratings</span>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-brand-navy uppercase tracking-wider text-xs mb-3">
              Help &amp; Legal
            </h4>
            <ul className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-slate-600 font-medium">
              <li>
                <Link to="/about" className="inline-flex items-center min-h-[28px] hover:text-brand-navy underline-offset-2 hover:underline">
                  About UniMandi
                </Link>
              </li>
              <li>
                <Link to="/faq" className="inline-flex items-center min-h-[28px] hover:text-brand-navy underline-offset-2 hover:underline">
                  FAQ
                </Link>
              </li>
              <li>
                <Link to="/terms" className="inline-flex items-center min-h-[28px] hover:text-brand-navy underline-offset-2 hover:underline">
                  Terms of Use
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="inline-flex items-center min-h-[28px] hover:text-brand-navy underline-offset-2 hover:underline">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/contact" className="inline-flex items-center min-h-[28px] hover:text-brand-navy underline-offset-2 hover:underline">
                  Contact Support
                </Link>
              </li>
              <li>
                <Link to="/orders" className="inline-flex items-center min-h-[28px] hover:text-brand-navy underline-offset-2 hover:underline">
                  Store Orders
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© 2026 UNIMANDI Marketplace. Built for university campuses.</p>
          <p className="flex items-center gap-1.5">
            Engineered with <Heart className="w-3.5 h-3.5 text-danger fill-danger" /> for student communities.
          </p>
        </div>
      </div>
    </footer>
  );
};
