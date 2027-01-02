"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, Mic, MicOff, Send, Volume2, VolumeX } from "lucide-react";
import type { HotspotItemResponse } from "@/lib/api/types";
import { useSpeechRecognition } from "@/lib/hooks/useSpeechRecognition";
import { useSpeechSynthesis } from "@/lib/hooks/useSpeechSynthesis";
import {
  useShopkeeperStore,
  type ShopkeeperChatMessage,
} from "@/lib/store/useShopkeeperStore";

interface ChatAction {
  type: "FETCH_PRODUCT" | "PREPARE_BILL";
  productId?: string;
  productName?: string;
  quantity?: number;
}

interface PendingFetchItem {
  productId?: string;
  productName: string;
}

export type InteractionMode = "chat" | "talk";

export function ShopkeeperChatPanel({
  shopName,
  hotspots,
  onPrepareBill,
  mode: controlledMode,
  onModeChange,
  compact = false,
}: {
  shopName: string;
  hotspots: HotspotItemResponse[];
  onPrepareBill?: () => void;
  mode?: InteractionMode;
  onModeChange?: (mode: InteractionMode) => void;
  compact?: boolean;
}) {
  const [internalMode, setInternalMode] = useState<InteractionMode>("chat");
  const mode = controlledMode ?? internalMode;
  const setMode = useCallback(
    (next: InteractionMode) => {
      if (onModeChange) onModeChange(next);
      else setInternalMode(next);
    },
    [onModeChange]
  );

  const [language, setLanguage] = useState<"en" | "hi">("en");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const pendingQueueRef = useRef<PendingFetchItem[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const phase = useShopkeeperStore((s) => s.phase);
  const messages = useShopkeeperStore((s) => s.chatMessages);
  const initChatWelcome = useShopkeeperStore((s) => s.initChatWelcome);
  const appendChatMessage = useShopkeeperStore((s) => s.appendChatMessage);
  const requestProductByName = useShopkeeperStore((s) => s.requestProductByName);
  const { isSupported: ttsSupported, isMuted, setIsMuted, speak, stopSpeaking } =
    useSpeechSynthesis();

  useEffect(() => {
    initChatWelcome(shopName);
  }, [initChatWelcome, shopName]);

  // Auto-scroll chat
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Execute queued FETCH_PRODUCT actions sequentially whenever shopkeeper returns to idle
  useEffect(() => {
    if (phase !== "idle" || pendingQueueRef.current.length === 0) return;
    const nextItem = pendingQueueRef.current.shift();
    if (nextItem) {
      requestProductByName(
        nextItem.productName,
        hotspots,
        undefined,
        nextItem.productId
      );
    }
  }, [phase, hotspots, requestProductByName]);

  const sendMessage = useCallback(
    async (textToSend: string) => {
      const trimmed = textToSend.trim();
      if (!trimmed || sending) return;

      stopSpeaking();
      const userMsg: ShopkeeperChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        text: trimmed,
      };
      appendChatMessage(userMsg);
      setInput("");
      setSending(true);

      try {
        const products = hotspots
          .map((h) => h.product)
          .filter((p): p is NonNullable<typeof p> => Boolean(p));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shopName,
            message: trimmed,
            language,
            history: messages.slice(-8).map((m) => ({
              role: m.role,
              content: m.text,
            })),
            products,
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          spokenText?: string;
          language?: "en" | "hi";
          actions?: ChatAction[];
        };

        const replyText =
          data.reply ??
          (language === "hi"
            ? "माफ़ कीजिए, मैं समझ नहीं पाया।"
            : "Sorry, I didn't catch that.");
        const spokenText = data.spokenText?.trim() || replyText;

        appendChatMessage({
          id: `a-${Date.now()}`,
          role: "assistant",
          text: replyText,
        });
        speak(spokenText);

        if (Array.isArray(data.actions)) {
          for (const action of data.actions) {
            if (action.type === "FETCH_PRODUCT" && (action.productId || action.productName)) {
              const count = Math.max(1, Math.min(5, Number(action.quantity ?? 1)));
              for (let i = 0; i < count; i++) {
                pendingQueueRef.current.push({
                  productId: action.productId,
                  productName: action.productName ?? trimmed,
                });
              }
            } else if (action.type === "PREPARE_BILL" && onPrepareBill) {
              onPrepareBill();
            }
          }

          // Trigger immediately if shopkeeper is currently idle
          if (
            useShopkeeperStore.getState().phase === "idle" &&
            pendingQueueRef.current.length > 0
          ) {
            const first = pendingQueueRef.current.shift();
            if (first) {
              requestProductByName(
                first.productName,
                hotspots,
                undefined,
                first.productId
              );
            }
          }
        }
      } catch {
        appendChatMessage({
          id: `e-${Date.now()}`,
          role: "assistant",
          text: "Unable to reach the shopkeeper assistant right now.",
        });
      } finally {
        setSending(false);
      }
    },
    [
      appendChatMessage,
      hotspots,
      language,
      messages,
      onPrepareBill,
      requestProductByName,
      sending,
      shopName,
      speak,
      stopSpeaking,
    ]
  );

  const { isSupported: micSupported, isListening, micError, startListening, stopListening } =
    useSpeechRecognition({
      language,
      onTranscript: (text) => setInput(text),
      onFinalTranscript: (text) => {
        if (mode === "talk") {
          void sendMessage(text);
        } else {
          setInput(text);
        }
      },
    });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  const latestAssistantMsg =
    [...messages].reverse().find((m) => m.role === "assistant")?.text ?? "";

  if (mode === "talk") {
    return (
      <div
        className={`flex flex-col border border-charcoal/15 bg-cream/95 shadow-sm backdrop-blur-xs ${
          compact ? "w-80 p-3.5" : "p-5"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-charcoal/10 pb-2.5">
          <div>
            <p className="font-mono text-[10px] tracking-[0.14em] text-olive uppercase">
              Voice Talk
            </p>
            <h3 className="text-xs font-semibold text-charcoal">
              Speak in EN / हिन्दी
            </h3>
          </div>

          <div className="flex items-center gap-1">
            {!compact && (
              <button
                type="button"
                onClick={() => setMode("chat")}
                className="inline-flex items-center gap-1 rounded-full border border-charcoal/15 bg-beige/60 px-2.5 py-1 font-mono text-[10px] text-charcoal uppercase hover:border-forest hover:text-forest"
              >
                <MessageSquare className="h-3 w-3" /> Chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setLanguage("en")}
              className={`rounded-full px-2 py-1 font-mono text-[10px] uppercase ${
                language === "en"
                  ? "bg-forest text-cream"
                  : "border border-charcoal/15 bg-cream text-charcoal"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLanguage("hi")}
              className={`rounded-full px-2 py-1 font-mono text-[10px] uppercase ${
                language === "hi"
                  ? "bg-forest text-cream"
                  : "border border-charcoal/15 bg-cream text-charcoal"
              }`}
            >
              हिन्दी
            </button>
            {ttsSupported && (
              <button
                type="button"
                onClick={() => {
                  if (!isMuted) stopSpeaking();
                  setIsMuted((m) => !m);
                }}
                title={isMuted ? "Unmute Shopkeeper Voice" : "Mute Shopkeeper Voice"}
                className="rounded-full border border-charcoal/15 bg-cream p-1.5 text-charcoal hover:border-forest"
              >
                {isMuted ? (
                  <VolumeX className="h-3.5 w-3.5 text-stone" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-forest" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Voice Controls & Latest Spoken Reply (Chat hidden) */}
        <div className="mt-3 flex flex-col items-center gap-3 text-center">
          {micSupported ? (
            <button
              type="button"
              disabled={sending}
              onClick={isListening ? stopListening : startListening}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-mono text-xs font-semibold tracking-[0.08em] uppercase transition-all ${
                isListening
                  ? "animate-pulse bg-red-800 text-cream shadow-md"
                  : "bg-forest text-cream hover:bg-forest-dark disabled:opacity-50"
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="h-4 w-4" /> Listening... Tap to Stop
                </>
              ) : sending ? (
                <>
                  <Mic className="h-4 w-4" /> Shopkeeper Thinking...
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />{" "}
                  {language === "hi" ? "बोलने के लिए दबाएँ" : "Tap to Talk"}
                </>
              )}
            </button>
          ) : (
            <p className="text-xs text-stone">
              Voice recognition is not supported in this browser. Switch to Chat mode.
            </p>
          )}

          {isListening && input && (
            <p className="w-full border border-forest/20 bg-forest/5 px-3 py-1.5 text-xs text-charcoal italic">
              &ldquo;{input}&rdquo;
            </p>
          )}

          {micError && <p className="text-[11px] text-red-900">{micError}</p>}

          {latestAssistantMsg && (
            <div className="w-full border border-charcoal/10 bg-beige/60 px-3 py-2 text-left text-xs leading-relaxed text-charcoal">
              <span className="mr-1.5 font-mono text-[10px] font-semibold text-forest uppercase">
                Shopkeeper:
              </span>
              {latestAssistantMsg}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col border border-charcoal/12 bg-beige/95 backdrop-blur-xs ${
        compact ? "h-[380px] w-80 shadow-lg" : "h-[460px] bg-beige/45"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-charcoal/10 px-4 py-3">
        <div>
          <p className="font-mono text-[10px] tracking-[0.14em] text-olive uppercase">
            Virtual Shopkeeper
          </p>
          <h3 className="text-sm font-semibold text-charcoal">
            Talk or Type (EN / HI)
          </h3>
        </div>

        <div className="flex items-center gap-1.5">
          {!compact && (
            <button
              type="button"
              onClick={() => setMode("talk")}
              title="Switch to Voice Talk mode (hides chat)"
              className="inline-flex items-center gap-1 rounded-full border border-charcoal/15 bg-cream px-2.5 py-1 font-mono text-[10px] text-charcoal uppercase hover:border-forest hover:text-forest"
            >
              <Mic className="h-3 w-3" /> Talk
            </button>
          )}
          <button
            type="button"
            onClick={() => setLanguage("en")}
            className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase ${
              language === "en"
                ? "bg-forest text-cream"
                : "border border-charcoal/15 bg-cream text-charcoal"
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLanguage("hi")}
            className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase ${
              language === "hi"
                ? "bg-forest text-cream"
                : "border border-charcoal/15 bg-cream text-charcoal"
            }`}
          >
            हिन्दी
          </button>
          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                if (!isMuted) stopSpeaking();
                setIsMuted((m) => !m);
              }}
              title={isMuted ? "Unmute Shopkeeper Voice" : "Mute Shopkeeper Voice"}
              className="rounded-full border border-charcoal/15 bg-cream p-1.5 text-charcoal hover:border-forest"
            >
              {isMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-stone" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-forest" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[88%] px-3.5 py-2.5 text-xs leading-relaxed ${
              m.role === "user"
                ? "ml-auto bg-forest text-cream"
                : "border border-charcoal/12 bg-cream text-charcoal"
            }`}
          >
            {m.text}
          </div>
        ))}
        {sending && (
          <div className="max-w-[70%] border border-charcoal/12 bg-cream px-3.5 py-2 font-mono text-[11px] text-stone">
            Shopkeeper is thinking...
          </div>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-1.5 border-t border-charcoal/10 px-3 py-2">
        {(language === "hi"
          ? ["क्या ऑफर चल रहा है?", "नमक ले आओ", "क्या क्या सामान है?"]
          : ["What offers do you have?", "Show available items", "Bring me Salt"]
        ).map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={sending}
            onClick={() => void sendMessage(prompt)}
            className="rounded-full border border-charcoal/15 bg-cream px-2.5 py-1 text-[10px] text-charcoal transition-colors hover:border-forest hover:text-forest"
          >
            {prompt}
          </button>
        ))}
      </div>

      {micError && (
        <p className="px-3 pb-1 text-[11px] text-red-900">{micError}</p>
      )}

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-charcoal/10 bg-cream p-2.5"
      >
        {micSupported && (
          <button
            type="button"
            onClick={isListening ? stopListening : startListening}
            title={isListening ? "Stop Listening" : "Speak in English or Hindi"}
            className={`rounded-full p-2 transition-colors ${
              isListening
                ? "animate-pulse bg-red-800 text-cream"
                : "border border-charcoal/15 bg-beige/60 text-charcoal hover:border-forest"
            }`}
          >
            {isListening ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>
        )}

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            language === "hi"
              ? "हिंदी या English में पूछें..."
              : "Ask for a product or offer..."
          }
          className="flex-1 bg-transparent px-2 py-1.5 text-xs text-charcoal focus:outline-none"
        />

        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="rounded-full bg-forest p-2 text-cream transition-colors hover:bg-forest-dark disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
