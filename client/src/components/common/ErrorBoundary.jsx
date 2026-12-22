import React from "react";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import { Button } from "../ui";

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Something went wrong while rendering this screen.",
    };
  }

  componentDidCatch(error, errorInfo) {
    if (import.meta.env.VITE_SENTRY_DSN) {
      import("@sentry/react")
        .then((Sentry) => {
          Sentry.captureException(error, { extra: errorInfo });
        })
        .catch(() => {});
    }
    console.error("UniMandi ErrorBoundary caught:", error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-brand-canvas text-brand-navy flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-card p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" aria-hidden="true" />
            </div>
            <h1 className="font-heading font-bold text-xl text-brand-navy">
              Oops — something hit a snag
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                variant="primary"
                onClick={() => window.location.reload()}
                className="flex-1"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reload App</span>
              </Button>
              <a
                href="/"
                onClick={this.handleReset}
                className="btn-secondary flex-1"
              >
                <Home className="w-4 h-4" />
                <span>Go Home</span>
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
