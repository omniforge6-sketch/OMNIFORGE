"use client";

import React from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "success"
  | "destructive";

export type ButtonSize = "xs" | "sm" | "md" | "lg";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border border-violet-500/80 bg-gradient-to-b from-violet-500 to-violet-600 text-white shadow-[0_4px_16px_rgba(124,58,237,0.32)] hover:from-violet-400 hover:to-violet-600 hover:shadow-[0_6px_22px_rgba(124,58,237,0.45)]",
  secondary:
    "border border-[var(--of-hairline)] bg-[var(--of-surface-2)] text-gray-100 hover:bg-white/[0.08] hover:border-white/30 hover:text-white",
  outline:
    "border border-violet-500/45 bg-violet-600/10 text-violet-200 hover:bg-violet-600/20 hover:border-violet-400 hover:text-white",
  ghost:
    "border border-transparent bg-transparent text-gray-300 hover:bg-white/[0.07] hover:text-white",
  success:
    "border border-emerald-500/45 bg-emerald-600/20 text-emerald-200 hover:bg-emerald-600 hover:border-emerald-500 hover:text-white",
  destructive:
    "border border-rose-500/40 bg-rose-600/15 text-rose-200 hover:bg-rose-600 hover:border-rose-500 hover:text-white",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] gap-1.5",
  sm: "min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs gap-1.5",
  md: "min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm gap-2",
  lg: "min-h-[48px] px-6 py-3 rounded-2xl text-sm sm:text-base gap-2",
};

/**
 * Generates consistent accessible button classes for both <Button> and <Link> actions.
 */
export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}): string {
  return [
    "inline-flex items-center justify-center font-semibold tracking-tight text-center sm:whitespace-nowrap select-none",
    "transition-all duration-150 motion-reduce:transition-none",
    "hover:-translate-y-[0.5px] active:translate-y-0 active:scale-[0.98]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--of-canvas)]",
    "disabled:opacity-45 disabled:pointer-events-none cursor-pointer",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
}

/**
 * Standardized modern button primitive for OMNIFORGE client, member, and admin surfaces.
 */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      fullWidth = false,
      loading = false,
      disabled,
      type = "button",
      className = "",
      children,
      ...rest
    },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={Boolean(disabled || loading)}
        aria-busy={loading || undefined}
        className={buttonClasses({ variant, size, fullWidth, className })}
        {...rest}
      >
        {loading && (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
        )}
        {children}
      </button>
    );
  }
);
