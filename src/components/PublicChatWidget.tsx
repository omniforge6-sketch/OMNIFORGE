"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface PublicChatWidgetProps {
  brandName?: string;
  onOpenHireUs?: () => void;
}

const STARTER_QUESTIONS = [
  "What services do you offer?",
  "How do pricing and turnaround work?",
  "How do I start a project with Hire Us?",
  "How do I log in and track progress?",
];

export function PublicChatWidget({
  brandName = "OMNIFORGE",
  onOpenHireUs,
}: PublicChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [bottomOffset, setBottomOffset] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: `Hi! Ask me anything about ${brandName} services, portfolio projects, products, pricing estimates, or how to start a project.`,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("omniforge_chat_dismissed") === "1") {
        setDismissed(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Dynamically lift the floating widget above the footer so it never covers
  // the bottom Terms / Privacy Policy links when scrolled to the bottom.
  useEffect(() => {
    const updateBottomOffset = () => {
      const base = window.innerWidth < 768 ? 68 : 24;
      const footer = document.querySelector("footer");
      if (!footer) {
        setBottomOffset(base);
        return;
      }
      const rect = footer.getBoundingClientRect();
      const visibleFooterPx = Math.max(0, window.innerHeight - rect.top);
      setBottomOffset(visibleFooterPx > 0 ? Math.max(base, Math.round(visibleFooterPx + 12)) : base);
    };

    updateBottomOffset();
    window.addEventListener("scroll", updateBottomOffset, { passive: true });
    window.addEventListener("resize", updateBottomOffset);
    return () => {
      window.removeEventListener("scroll", updateBottomOffset);
      window.removeEventListener("resize", updateBottomOffset);
    };
  }, [dismissed]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  async function sendQuestion(rawQuestion: string) {
    const clean = rawQuestion.trim();
    if (!clean || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: clean.slice(0, 500),
    };

    const recentHistory = messages
      .filter((m) => m.id !== "welcome")
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setError("");
    setSending(true);

    try {
      const res = await fetch("/api/public/chat", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMsg.text,
          history: recentHistory,
          organizationUrl: honeypot,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Unable to get a response right now.");
      }

      const replyText =
        (typeof data.reply === "string" && data.reply.trim()) ||
        "Please click Hire Us above to share your requirements and receive a tailored response.";

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: replyText,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not connect to assistant."
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function handleReset() {
    setError("");
    setInput("");
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        text: `Hi! Ask me anything about ${brandName} services, portfolio projects, products, pricing estimates, or how to start a project.`,
      },
    ]);
  }

  function handleDismiss() {
    setOpen(false);
    setDismissed(true);
    try {
      window.sessionStorage.setItem("omniforge_chat_dismissed", "1");
    } catch {
      // Ignore storage errors
    }
  }

  if (dismissed) return null;

  return (
    <div
      style={bottomOffset !== null ? { bottom: `${bottomOffset}px` } : undefined}
      className="fixed bottom-[4.25rem] right-4 sm:right-6 md:bottom-6 z-40 flex flex-col items-end gap-2 transition-[bottom] duration-150 motion-reduce:transition-none"
    >
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={`${brandName} Information Assistant`}
          className="w-[calc(100vw-1.25rem)] max-w-[290px] sm:max-w-[305px] rounded-xl border border-[var(--of-hairline)] bg-[var(--of-surface,#11131A)] shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--of-hairline)] bg-[#0D0F15]">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-violet-300" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-xs sm:text-sm font-semibold text-white truncate">
                  {brandName} Assistant
                </p>
                <p className="text-[10px] text-emerald-300 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                  Public Studio Info · AI Powered
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset chat"
                title="Clear conversation"
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                aria-label="Close assistant"
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="p-3 sm:p-3.5 space-y-2.5 max-h-[46dvh] min-h-[210px] overflow-y-auto bg-[var(--of-canvas,#0B0C10)]"
          >
            {messages.map((m) => {
              const isUser = m.role === "user";
              return (
                <div
                  key={m.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[86%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? "bg-violet-600 text-white rounded-br-sm"
                        : "bg-[#141721] border border-white/[0.08] text-gray-200 rounded-bl-sm"
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm bg-[#141721] border border-white/[0.08] px-3 py-2 text-xs text-gray-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" aria-hidden="true" />
                  Thinking...
                </div>
              </div>
            )}

            {messages.length <= 2 && !sending && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendQuestion(q)}
                    className="rounded-lg border border-violet-500/25 bg-violet-500/10 hover:bg-violet-500/20 px-2.5 py-1 text-[11px] text-violet-200 text-left transition cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mx-3 mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300"
            >
              {error}
            </div>
          )}

          {/* Input + Hire Us Shortcut */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 sm:p-3 border-t border-[var(--of-hairline)] bg-[#0D0F15] space-y-2"
          >
            <div className="hidden" aria-hidden="true">
              <label htmlFor="chat-org-url">Organization Website</label>
              <input
                id="chat-org-url"
                name="organizationUrl"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                maxLength={500}
                aria-label="Ask a question about OMNIFORGE"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about services, projects, pricing..."
                className="flex-1 min-w-0 rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || input.trim().length < 2}
                aria-label="Send chat question"
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-violet-600 hover:bg-violet-500 text-white transition disabled:opacity-50 cursor-pointer shrink-0"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-gray-400 px-0.5">
              <span>Public info only · Do not share sensitive passwords</span>
              {onOpenHireUs && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenHireUs();
                  }}
                  className="inline-flex items-center gap-0.5 font-semibold text-violet-300 hover:text-violet-200 transition cursor-pointer shrink-0"
                >
                  Hire Us
                  <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      <div className="flex items-center gap-1.5">
        {!open && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Remove AI chat button"
            title="Hide AI chat"
            className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-white/20 bg-[#11131A]/95 hover:bg-rose-600/90 hover:border-rose-400 text-gray-300 hover:text-white shadow-md transition cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        )}

        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-label={open ? "Close AI chat assistant" : "Open AI information chat"}
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-600 hover:bg-violet-500 active:scale-[0.98] px-2.5 py-1.5 sm:px-3 sm:py-1.5 text-[11px] font-semibold text-white shadow-[0_8px_24px_rgba(124,58,237,0.4)] transition cursor-pointer"
        >
          {open ? (
            <>
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Close Chat</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <MessageSquare className="w-3.5 h-3.5 sm:hidden shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Ask AI</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
