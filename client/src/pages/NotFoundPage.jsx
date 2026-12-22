import React from "react";
import { Link } from "react-router-dom";
import { Compass, Home, ArrowLeft } from "lucide-react";
import { Button } from "../components/ui";

export function NotFoundPage() {
  return (
    <div className="py-12 px-4 flex items-center justify-center min-h-[60vh]">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-card p-6 sm:p-8 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-orange-50 text-brand-orange flex items-center justify-center mx-auto">
          <Compass className="w-8 h-8" aria-hidden="true" />
        </div>
        <div className="inline-flex px-3 py-1 rounded-full bg-brand-navy text-white text-xs font-bold">
          404 • Page Not Found
        </div>
        <h1 className="font-heading font-extrabold text-2xl text-brand-navy">
          This campus stall doesn&apos;t exist
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          The listing or route you opened may have been removed or the link might be mistyped.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
          <Link to="/" className="w-full sm:w-auto">
            <Button variant="primary" className="w-full">
              <Home className="w-4 h-4" />
              <span>Back to Feed</span>
            </Button>
          </Link>
          <Button
            variant="secondary"
            onClick={() => window.history.back()}
            className="w-full sm:w-auto"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go Back</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
