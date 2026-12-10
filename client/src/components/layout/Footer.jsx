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
                className="w-8 h-8 object-contain rounded-lg bg-white p-0.5 border border-slate-200 shadow-2xs"
              />
              <div className="flex items-center gap-2">
                <span className="font-heading font-black text-lg text-[#1B2A47] tracking-tight">
                  UNI<span className="text-[#FF8A2A]">MANDI</span>
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-orange-100 text-[#C25A0A]">
                  Campus Hub
                </span>
              </div>
            </div>
            <p className="text-xs font-bold text-[#1B2A47] mb-1.5">
              Buy • Sell • Rent • Connect
            </p>
            <p className="leading-relaxed text-slate-600 max-w-sm">
              Trust-verified campus rental &amp; resale mandi. Connecting juniors, seniors, and students across academic departments.
            </p>
          </div>

          <div>
            <h4 className="font-semibold text-[#1B2A47] uppercase tracking-wider text-[11px] mb-3">
              Campus Trust &amp; Safety
            </h4>
            <ul className="space-y-2 text-slate-600">
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>College Email Verification</span>
              </li>
              <li className="flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-[#FF8A2A]" />
                <span>Two-Sided Deal Confirmation</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#1B2A47]" />
                <span>5-Star Post-Deal Trust Ratings</span>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-[#1B2A47] uppercase tracking-wider text-[11px] mb-3">
              Help &amp; Legal
            </h4>
            <ul className="grid grid-cols-2 gap-y-2 gap-x-4 text-slate-600 font-medium">
              <li>
                <Link to="/about" className="hover:text-[#1B2A47] underline-offset-2 hover:underline">
                  About UniMandi
                </Link>
              </li>
              <li>
                <Link to="/faq" className="hover:text-[#1B2A47] underline-offset-2 hover:underline">
                  FAQ
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-[#1B2A47] underline-offset-2 hover:underline">
                  Terms of Use
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-[#1B2A47] underline-offset-2 hover:underline">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-[#1B2A47] underline-offset-2 hover:underline">
                  Contact Support
                </Link>
              </li>
              <li>
                <Link to="/orders" className="hover:text-[#1B2A47] underline-offset-2 hover:underline">
                  Store Orders
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-slate-500">
          <p>© 2026 UNIMANDI Marketplace. Built for university campuses.</p>
          <p className="flex items-center gap-1">
            Engineered with <Heart className="w-3 h-3 text-rose-500 fill-rose-500" /> for student communities.
          </p>
        </div>
      </div>
    </footer>
  );
};
