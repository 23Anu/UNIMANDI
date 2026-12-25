import React from "react";
import { Sparkles } from "lucide-react";

const AMBIENT_PARTICLES = [
  { top: "14%", left: "12%", size: "w-2.5 h-2.5", color: "bg-brand-orange/35", delay: "0s" },
  { top: "24%", right: "14%", size: "w-3 h-3", color: "bg-brand-navy/20", delay: "1.2s" },
  { top: "58%", left: "9%", size: "w-2 h-2", color: "bg-brand-navy/20", delay: "2.4s" },
  { top: "68%", right: "11%", size: "w-2.5 h-2.5", color: "bg-brand-orange/30", delay: "0.7s" },
  { top: "82%", left: "22%", size: "w-2 h-2", color: "bg-brand-orange/25", delay: "1.9s" },
  { top: "36%", right: "24%", size: "w-1.5 h-1.5", color: "bg-brand-orange/40", delay: "3.1s" },
];

/**
 * Temporary public Pre-Launch Coming Soon landing page.
 * Preserves the official UniMandi logo, palette (#1B2A47, #FF8A2A, #FDFDFB),
 * and typography (Poppins + Inter) while keeping all internal app routes intact.
 */
export const ComingSoonPage = () => {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-brand-canvas text-brand-navy flex flex-col justify-between">
      {/* Subtle Ambient Background Gradients */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-36 left-1/2 -translate-x-1/2 w-[560px] h-[560px] rounded-full blur-3xl opacity-35"
          style={{
            background:
              "radial-gradient(circle, rgba(255, 138, 42, 0.24) 0%, rgba(255, 138, 42, 0) 70%)",
          }}
        />
        <div
          className="absolute -bottom-44 -left-24 w-[460px] h-[460px] rounded-full blur-3xl opacity-25"
          style={{
            background:
              "radial-gradient(circle, rgba(27, 42, 71, 0.22) 0%, rgba(27, 42, 71, 0) 72%)",
          }}
        />
        <div
          className="absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full blur-3xl opacity-25"
          style={{
            background:
              "radial-gradient(circle, rgba(255, 138, 42, 0.16) 0%, rgba(27, 42, 71, 0.08) 45%, transparent 72%)",
          }}
        />

        {/* Subtle Floating Accent Particles */}
        {AMBIENT_PARTICLES.map((dot, idx) => (
          <span
            key={idx}
            className={`prelaunch-particle absolute rounded-full ${dot.size} ${dot.color} hidden sm:block`}
            style={{
              top: dot.top,
              left: dot.left,
              right: dot.right,
              animationDelay: dot.delay,
            }}
          />
        ))}
      </div>

      {/* Main Centered Pre-Launch Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-12 sm:px-8 sm:py-16">
        <div className="w-full max-w-2xl mx-auto text-center flex flex-col items-center">
          {/* Official UniMandi Logo with Entrance, Float & Soft Glow */}
          <div className="prelaunch-logo-enter mb-8 sm:mb-10">
            <div className="prelaunch-logo-float relative inline-flex items-center justify-center">
              <div
                aria-hidden="true"
                className="prelaunch-logo-glow absolute -inset-4 rounded-[28px] blur-2xl"
                style={{
                  background:
                    "radial-gradient(circle, rgba(255, 138, 42, 0.35) 0%, rgba(27, 42, 71, 0.14) 60%, transparent 75%)",
                }}
              />
              <div className="relative rounded-[24px] bg-white/95 p-4 sm:p-5 border border-slate-200/90 shadow-card-hover backdrop-blur-sm">
                <img
                  src="/logo-192.png"
                  alt="UniMandi Official Logo"
                  width={128}
                  height={128}
                  loading="eager"
                  decoding="async"
                  className="w-24 h-24 sm:w-32 sm:h-32 object-contain select-none"
                />
              </div>
            </div>
          </div>

          {/* Hero Section */}
          <section aria-labelledby="prelaunch-hero-heading" className="w-full">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-sm mb-5">
              <Sparkles className="w-3.5 h-3.5 text-brand-orange shrink-0" aria-hidden="true" />
              <span className="text-xs sm:text-sm font-semibold tracking-wide text-brand-navy">
                Welcome to UniMandi
              </span>
            </div>

            <h1
              id="prelaunch-hero-heading"
              className="font-heading text-3xl sm:text-5xl font-extrabold tracking-tight text-brand-navy leading-[1.15] mb-5"
            >
              Something Exciting{" "}
              <span className="text-brand-orange">Is Coming!</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mx-auto">
              An innovative platform designed to bring a smarter, simpler and more
              connected marketplace experience. We&apos;re working behind the scenes
              to bring you something special.
            </p>
          </section>

          {/* About UniMandi Section */}
          <section
            aria-labelledby="prelaunch-about-heading"
            className="w-full mt-9 sm:mt-11"
          >
            <div className="rounded-card bg-white/90 border border-slate-200/90 shadow-card px-6 py-6 sm:px-8 sm:py-7 text-center backdrop-blur-sm transition-shadow duration-300 hover:shadow-card-hover">
              <h2
                id="prelaunch-about-heading"
                className="font-heading text-xs sm:text-sm font-bold uppercase tracking-[0.16em] text-brand-orange mb-3"
              >
                About UniMandi
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl mx-auto">
                UniMandi is getting ready to transform the way people discover,
                connect and explore marketplace opportunities. Our goal is to create
                a seamless, accessible and user-friendly experience that makes
                marketplace interactions smarter and easier.
              </p>
            </div>
          </section>

          {/* Launching Soon Announcement */}
          <section
            aria-label="Launch Announcement"
            className="w-full mt-10 sm:mt-12"
          >
            <div className="relative inline-flex flex-col items-center px-6 py-5 sm:px-10 sm:py-6 rounded-card bg-brand-navy text-white shadow-card-hover overflow-hidden">
              <div
                aria-hidden="true"
                className="prelaunch-logo-glow absolute -inset-x-6 -bottom-10 h-24 blur-2xl opacity-50"
                style={{
                  background:
                    "radial-gradient(circle, rgba(255, 138, 42, 0.55) 0%, transparent 70%)",
                }}
              />

              <p className="relative text-xs font-semibold uppercase tracking-[0.22em] text-slate-300 mb-2">
                THE WAIT IS ALMOST OVER
              </p>

              <div className="relative inline-flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex h-2.5 w-2.5 rounded-full bg-brand-orange animate-pulse"
                />
                <p className="font-heading text-lg sm:text-2xl font-extrabold tracking-wide text-white animate-pulse">
                  OFFICIALLY <span className="text-brand-orange">LAUNCHING SOON!</span>
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Minimal Brand Footer */}
      <footer className="relative z-10 py-5 px-4 text-center border-t border-slate-200/60 bg-brand-canvas/80 backdrop-blur-sm">
        <p className="text-xs sm:text-sm text-slate-500">
          © {new Date().getFullYear()} UniMandi. All rights reserved.
        </p>
      </footer>
    </div>
  );
};
