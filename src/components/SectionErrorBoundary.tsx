"use client";

import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface SectionErrorBoundaryProps {
  sectionName: string;
  children: React.ReactNode;
  onRetry?: () => void;
  compact?: boolean;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  retryCount: number;
}

export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, retryCount: 0 };
  }

  static getDerivedStateFromError(): Partial<SectionErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    if (typeof window === "undefined") return;
    fetch("/api/telemetry/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        source: "section_boundary",
        name: error?.name || "SectionRenderError",
        message: `${this.props.sectionName}: ${error?.message || "Render crash"}`,
        route: window.location.pathname,
      }),
    }).catch(() => {});
  }

  handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      retryCount: prev.retryCount + 1,
    }));
    this.props.onRetry?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className={`rounded-2xl border border-amber-500/35 bg-[#12131a] ${
            this.props.compact ? "p-4" : "p-6 sm:p-8"
          } flex flex-col items-center justify-center text-center gap-3`}
        >
          <div className="w-10 h-10 rounded-xl border border-amber-500/35 bg-amber-500/10 flex items-center justify-center text-amber-300">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md">
            <p className="text-sm font-semibold text-white">
              Unable to display {this.props.sectionName}
            </p>
            <p className="text-xs text-gray-300">
              A rendering error interrupted this section. Other parts of the page
              continue working normally.
            </p>
          </div>
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry Section
          </button>
        </div>
      );
    }

    return (
      <React.Fragment key={this.state.retryCount}>
        {this.props.children}
      </React.Fragment>
    );
  }
}
