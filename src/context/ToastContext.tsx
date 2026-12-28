"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";

export type ToastVariant = "success" | "error" | "warning" | "info" | "loading";

export interface ToastAction {
  label: string;
  onClick: () => Promise<void> | void;
}

export interface ToastOptions {
  variant?: ToastVariant;
  title: string;
  description?: string;
  durationMs?: number;
  dedupeKey?: string;
  action?: ToastAction;
}

interface ToastRecord extends Required<Pick<ToastOptions, "variant" | "title">> {
  id: string;
  description?: string;
  durationMs: number;
  dedupeKey?: string;
  action?: ToastAction;
}

interface ToastContextValue {
  showToast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
  success: (title: string, description?: string, action?: ToastAction) => string;
  error: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; bg: string; iconColor: string; Icon: typeof CheckCircle2 }
> = {
  success: {
    border: "border-emerald-500/40",
    bg: "bg-[#101916]/95",
    iconColor: "text-emerald-400",
    Icon: CheckCircle2,
  },
  error: {
    border: "border-rose-500/40",
    bg: "bg-[#1b1115]/95",
    iconColor: "text-rose-400",
    Icon: XCircle,
  },
  warning: {
    border: "border-amber-500/40",
    bg: "bg-[#1a160f]/95",
    iconColor: "text-amber-400",
    Icon: AlertTriangle,
  },
  info: {
    border: "border-violet-500/40",
    bg: "bg-[#12131c]/95",
    iconColor: "text-violet-400",
    Icon: Info,
  },
  loading: {
    border: "border-cyan-500/40",
    bg: "bg-[#10161c]/95",
    iconColor: "text-cyan-400",
    Icon: Loader2,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const mapSnapshot = timersRef.current;
    return () => {
      mapSnapshot.forEach((timer) => window.clearTimeout(timer));
      mapSnapshot.clear();
    };
  }, []);

  const showToast = useCallback(
    (options: ToastOptions) => {
      const variant = options.variant || "info";
      const durationMs =
        options.durationMs !== undefined
          ? options.durationMs
          : variant === "loading"
            ? 0
            : options.action
              ? 8500
              : variant === "error"
                ? 6000
                : 4200;
      const dedupeKey = options.dedupeKey || `${variant}:${options.title}`;
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setToasts((prev) => {
        const filtered = prev.filter((t) => {
          const sameKey = t.dedupeKey === dedupeKey;
          if (sameKey) {
            const oldTimer = timersRef.current.get(t.id);
            if (oldTimer !== undefined) {
              window.clearTimeout(oldTimer);
              timersRef.current.delete(t.id);
            }
          }
          return !sameKey;
        });
        return [
          ...filtered.slice(-3),
          {
            id,
            variant,
            title: options.title,
            description: options.description,
            durationMs,
            dedupeKey,
            action: options.action,
          },
        ];
      });

      if (durationMs > 0 && typeof window !== "undefined") {
        const timer = window.setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast]
  );

  const success = useCallback(
    (title: string, description?: string, action?: ToastAction) =>
      showToast({ variant: "success", title, description, action }),
    [showToast]
  );
  const error = useCallback(
    (title: string, description?: string) =>
      showToast({ variant: "error", title, description }),
    [showToast]
  );
  const warning = useCallback(
    (title: string, description?: string) =>
      showToast({ variant: "warning", title, description }),
    [showToast]
  );
  const info = useCallback(
    (title: string, description?: string) =>
      showToast({ variant: "info", title, description }),
    [showToast]
  );

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, dismissToast, success, error, warning, info }),
    [showToast, dismissToast, success, error, warning, info]
  );

  async function handleAction(toast: ToastRecord) {
    if (!toast.action) return;
    const oldTimer = timersRef.current.get(toast.id);
    if (oldTimer !== undefined) {
      window.clearTimeout(oldTimer);
      timersRef.current.delete(toast.id);
    }
    setBusyActionId(toast.id);
    try {
      await toast.action.onClick();
      dismissToast(toast.id);
    } catch (err) {
      dismissToast(toast.id);
      error(
        "Undo failed",
        err instanceof Error ? err.message : "Unable to restore previous state."
      );
    } finally {
      setBusyActionId(null);
    }
  }

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions removals"
        className="pointer-events-none fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-5 sm:bottom-5 z-[70] flex flex-col gap-2 sm:w-full sm:max-w-sm"
      >
        {toasts.map((t) => {
          const style = VARIANT_STYLES[t.variant];
          const IconComponent = style.Icon;
          const actionBusy = busyActionId === t.id;
          return (
            <div
              key={t.id}
              role={t.variant === "error" ? "alert" : "status"}
              className={`pointer-events-auto rounded-2xl border ${style.border} ${style.bg} backdrop-blur-xl p-3.5 shadow-[0_18px_40px_-15px_rgba(0,0,0,0.85)] flex items-start gap-3 text-left`}
            >
              <IconComponent
                className={`w-4 h-4 mt-0.5 shrink-0 ${style.iconColor} ${
                  t.variant === "loading" ? "animate-spin" : ""
                }`}
                aria-hidden="true"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white leading-snug break-words">
                  {t.title}
                </p>
                {t.description && (
                  <p className="text-[11px] text-gray-300 mt-0.5 leading-snug break-words">
                    {t.description}
                  </p>
                )}
                {t.action && (
                  <div className="mt-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleAction(t)}
                      className="inline-flex items-center gap-1 rounded-lg border border-violet-500/45 bg-violet-600/20 hover:bg-violet-600/35 px-2.5 py-1 text-[11px] font-semibold text-violet-100 transition cursor-pointer disabled:opacity-50"
                    >
                      {actionBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      )}
                      {t.action.label}
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="text-gray-400 hover:text-white p-0.5 rounded-lg transition cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: () => "",
      dismissToast: () => {},
      success: () => "",
      error: () => "",
      warning: () => "",
      info: () => "",
    };
  }
  return ctx;
}
