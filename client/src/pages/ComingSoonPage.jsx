import React from "react";

const HEADING_FONT = { fontFamily: "'Manrope', 'Inter', system-ui, sans-serif" };
const SERIF_FONT = { fontFamily: "'Playfair Display', Georgia, serif" };
const BODY_FONT = { fontFamily: "'Inter', system-ui, -apple-system, sans-serif" };

/**
 * Refined, agency-style editorial Pre-Launch landing page for UniMandi.
 * Palette:
 *   Primary Forest Green: #123D32
 *   Background Warm Ivory: #F5F1E8
 *   Secondary Sage Green: #DCE7DF
 *   Accent Muted Gold: #C5A46D
 *   Text Charcoal: #26312D
 *   Pure White: #FFFFFF
 */
export const ComingSoonPage = () => {
  return (
    <div
      style={BODY_FONT}
      className="relative min-h-screen w-full bg-[#F5F1E8] text-[#26312D] flex flex-col justify-between selection:bg-[#123D32] selection:text-[#FFFFFF]"
    >
      {/* Subtle Paper Grain Overlay & Quiet Architectural Frame Lines */}
      <div
        aria-hidden="true"
        className="prelaunch-grain pointer-events-none fixed inset-0 opacity-[0.03] mix-blend-multiply"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-4 sm:inset-x-8 lg:inset-x-12 inset-y-4 sm:inset-y-6 border border-[#123D32]/[0.09]"
      >
        {/* Subtle Corner Registration Accents */}
        <span className="absolute -top-px -left-px w-3 h-3 border-t border-l border-[#C5A46D]" />
        <span className="absolute -top-px -right-px w-3 h-3 border-t border-r border-[#C5A46D]" />
        <span className="absolute -bottom-px -left-px w-3 h-3 border-b border-l border-[#C5A46D]" />
        <span className="absolute -bottom-px -right-px w-3 h-3 border-b border-r border-[#C5A46D]" />
      </div>

      {/* Top Editorial Header Rule */}
      <header className="relative z-10 w-full max-w-4xl mx-auto px-8 sm:px-14 pt-10 sm:pt-12">
        <div className="flex items-center justify-between border-b border-[#123D32]/12 pb-4 text-xs tracking-[0.14em] text-[#123D32]/80">
          <span style={HEADING_FONT} className="font-semibold">
            UNIMANDI
          </span>
          <span className="inline-flex items-center gap-2 font-medium text-[#26312D]/75">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C5A46D]" aria-hidden="true" />
            <span>Preview</span>
          </span>
        </div>
      </header>

      {/* Main Centered Editorial Content */}
      <main className="relative z-10 flex-1 flex flex-col justify-center w-full max-w-3xl mx-auto px-8 sm:px-14 py-12 sm:py-16">
        {/* Hero Section */}
        <section aria-labelledby="prelaunch-hero-heading" className="text-center flex flex-col items-center">
          {/* Official UniMandi Logo — Clean Plinth + Subtle Entrance & Gentle Highlight */}
          <div className="prelaunch-logo-enter mb-8 sm:mb-10">
            <div className="prelaunch-logo-float relative inline-flex flex-col items-center">
              <div className="relative bg-[#FFFFFF] border border-[#123D32]/12 px-5 py-4 sm:px-6 sm:py-5 rounded-xl shadow-[0_2px_10px_rgba(18,61,50,0.04)]">
                <img
                  src="/logo-192.png"
                  alt="UniMandi"
                  width={112}
                  height={112}
                  loading="eager"
                  decoding="async"
                  className="w-24 h-24 sm:w-28 sm:h-28 object-contain select-none"
                />
              </div>
              <div
                aria-hidden="true"
                className="prelaunch-gold-rule mt-4 h-[1.5px] w-14 bg-[#C5A46D]"
              />
            </div>
          </div>

          <h1
            id="prelaunch-hero-heading"
            style={HEADING_FONT}
            className="text-3xl sm:text-[2.65rem] font-semibold tracking-[-0.025em] text-[#123D32] leading-[1.16] max-w-xl"
          >
            Something New Is{" "}
            <span style={SERIF_FONT} className="italic font-medium text-[#123D32]">
              Growing.
            </span>
          </h1>

          <p className="mt-5 text-[15px] sm:text-[17px] text-[#26312D]/85 leading-[1.7] max-w-lg font-normal">
            UniMandi is preparing to bring you a smarter and more connected
            marketplace experience. A new way to discover, connect and explore is
            almost here.
          </p>
        </section>

        {/* Minimal Geometric Exchange Motif Divider */}
        <div
          aria-hidden="true"
          className="my-10 sm:my-12 flex items-center justify-center gap-4"
        >
          <span className="h-px flex-1 max-w-[110px] bg-[#123D32]/15" />
          <svg
            width="28"
            height="16"
            viewBox="0 0 28 16"
            fill="none"
            className="text-[#C5A46D] shrink-0"
          >
            <circle cx="9" cy="8" r="6" stroke="#123D32" strokeOpacity="0.32" strokeWidth="1" />
            <circle cx="19" cy="8" r="6" stroke="#123D32" strokeOpacity="0.32" strokeWidth="1" />
            <circle cx="14" cy="8" r="1.75" fill="#C5A46D" />
          </svg>
          <span className="h-px flex-1 max-w-[110px] bg-[#123D32]/15" />
        </div>

        {/* Editorial About Section */}
        <section
          aria-labelledby="prelaunch-about-heading"
          className="max-w-xl mx-auto text-center"
        >
          <h2
            id="prelaunch-about-heading"
            style={HEADING_FONT}
            className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#123D32] leading-[1.3]"
          >
            Built for a Better Marketplace Experience.
          </h2>
          <p className="mt-3.5 text-[15px] sm:text-base text-[#26312D]/80 leading-[1.7]">
            UniMandi is taking shape with a simple vision: to make marketplace
            interactions more accessible, connected and seamless.
          </p>
        </section>

        {/* Launch Announcement Section */}
        <section
          aria-label="Launch Announcement"
          className="mt-11 sm:mt-14 flex justify-center"
        >
          <div className="w-full max-w-md bg-[#DCE7DF]/65 border border-[#123D32]/15 rounded-xl px-6 py-6 sm:px-8 sm:py-7 text-center">
            <p className="text-[11px] sm:text-xs font-medium uppercase tracking-[0.22em] text-[#26312D]/75">
              GOOD THINGS TAKE SHAPE
            </p>
            <div className="mx-auto my-3 h-px w-10 bg-[#C5A46D]" aria-hidden="true" />
            <p
              style={HEADING_FONT}
              className="text-xl sm:text-2xl font-semibold tracking-[-0.015em] text-[#123D32]"
            >
              UniMandi is{" "}
              <span style={SERIF_FONT} className="italic font-medium text-[#123D32] underline decoration-[#C5A46D]/75 decoration-[1.5px] underline-offset-[5px]">
                Launching Soon.
              </span>
            </p>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="relative z-10 w-full max-w-4xl mx-auto px-8 sm:px-14 pb-9 sm:pb-11">
        <div className="border-t border-[#123D32]/12 pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#26312D]/65">
          <span>© {new Date().getFullYear()} UniMandi</span>
          <span>Crafted for a connected marketplace</span>
        </div>
      </footer>
    </div>
  );
};
