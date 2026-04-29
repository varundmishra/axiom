"use client";

import { useEffect, useRef } from "react";
import { ChatMessageView } from "@/components/chat-message";
import { TypingIndicator } from "@/components/typing-indicator";
import { Hero } from "@/components/hero";
import type { ChatMessage } from "@/lib/types";

interface ChatCanvasProps {
  messages: ChatMessage[];
  busy: boolean;
  onPrefill: (text: string) => void;
}

export function ChatCanvas({ messages, busy, onPrefill }: ChatCanvasProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  if (!messages.length) {
    return (
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <Hero onPrefill={onPrefill} />
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        {messages.map((m) => (
          <ChatMessageView key={m.id} message={m} />
        ))}
        {busy && <TypingIndicator />}
      </div>
    </div>
  );
}
