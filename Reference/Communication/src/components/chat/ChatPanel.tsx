'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Minimize2,
  Maximize2,
  Trash2,
  ShoppingBag,
  AlertCircle,
} from 'lucide-react';
import { useShopStore, WELCOME_MESSAGE } from '@/store/useShopStore';
import { useSpeechSynthesis } from '@/hooks/useSpeechSynthesis';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { ChatApiResponse } from '@/types/shop';

function ListeningWaveform() {
  return (
    <div className="flex items-center gap-1 px-1" aria-label="Listening waveform">
      {[0, 1, 2, 3, 4].map((bar) => (
        <motion.span
          key={bar}
          className="w-1 rounded-full bg-emerald-400"
          animate={{ height: ['6px', '18px', '8px'] }}
          transition={{
            duration: 0.65,
            repeat: Infinity,
            delay: bar * 0.1,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  );
}

export const ChatPanel: React.FC = () => {
  const {
    sessionId,
    messages,
    cart,
    total,
    animationState,
    isMuted,
    isThinking,
    isMinimized,
    isMaximized,
    draftInput,
    hasGreeted,
    addMessage,
    setCartState,
    setAnimationState,
    toggleMute,
    setThinking,
    setMinimized,
    setMaximized,
    setDraftInput,
    setHasGreeted,
    triggerFetchProduct,
    triggerHandover,
    clearConversation,
  } = useShopStore();

  const [apiError, setApiError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { speak, stopSpeaking, isTtsSupported, supportsMaleHindi } =
    useSpeechSynthesis();
  const {
    isSupported: isSttSupported,
    isListening,
    micError,
    clearMicError,
    toggleListening,
    stopListening,
  } = useSpeechRecognition(stopSpeaking);

  // Initial store entry greeting
  useEffect(() => {
    if (!hasGreeted) {
      setHasGreeted(true);
      setAnimationState('greeting');
      const timer = setTimeout(() => {
        const state = useShopStore.getState();
        if (!state.isSpeaking && !state.isListening && !state.isThinking) {
          state.setAnimationState('idle');
        }
      }, 3200);
      return () => clearTimeout(timer);
    }
  }, [hasGreeted, setAnimationState, setHasGreeted]);

  // Auto-scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking, isMinimized]);

  // Auto-expand input box when speech/typed text wraps onto multiple lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draftInput, isMinimized]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = draftInput.trim();
    if (!trimmed || isThinking) return;

    if (isListening) {
      stopListening();
    }
    stopSpeaking();
    setApiError(null);
    clearMicError();

    addMessage('user', trimmed);
    setDraftInput('');
    setThinking(true);
    setAnimationState('thinking');

    try {
      const historyPayload = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: trimmed },
      ];

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          messages: historyPayload,
          cart: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
          preferDevanagariHindi: supportsMaleHindi,
        }),
      });

      const data = (await res.json()) as ChatApiResponse;

      if (!res.ok || data.error) {
        const errMsg = data.error || 'Could not reach the shopkeeper right now.';
        setApiError(errMsg);
        setAnimationState('idle');
        return;
      }

      if (Array.isArray(data.cart)) {
        setCartState(data.cart, data.total ?? 0);
      }

      if (data.paymentConfirmed) {
        triggerHandover();
      } else if (data.addedProductIds && data.addedProductIds.length > 0) {
        const latestId = data.addedProductIds[data.addedProductIds.length - 1];
        triggerFetchProduct(latestId);
      }

      addMessage('assistant', data.reply);
      if (!isMuted && isTtsSupported) {
        speak(data.reply);
      } else if (!data.paymentConfirmed && !(data.addedProductIds?.length)) {
        setAnimationState('idle');
      }
    } catch {
      setApiError('Network error. Please check your connection and try again.');
      setAnimationState('idle');
    } finally {
      setThinking(false);
    }
  };

  const handleClear = () => {
    stopSpeaking();
    if (isListening) stopListening();
    setApiError(null);
    clearMicError();
    clearConversation();
    if (!isMuted && isTtsSupported) {
      speak(WELCOME_MESSAGE);
    }
  };

  const handleOpenChat = () => {
    setMinimized(false);
    if (!isMuted && isTtsSupported) {
      const lastAssistantMsg = [...messages]
        .reverse()
        .find((m) => m.role === 'assistant');
      if (lastAssistantMsg) {
        speak(lastAssistantMsg.content);
      }
    }
  };

  const statusLabel = isThinking
    ? 'Thinking...'
    : isListening
      ? 'Listening to you...'
      : animationState === 'speaking'
        ? 'Speaking...'
        : 'Online • Ready to help';

  if (isMinimized) {
    return (
      <motion.button
        type="button"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={handleOpenChat}
        className="fixed bottom-5 right-5 z-30 flex items-center gap-3 rounded-full border border-white/20 bg-slate-950/75 px-4 py-2.5 text-white shadow-2xl backdrop-blur-xl transition hover:bg-slate-900/90"
      >
        <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-orange-700 text-sm font-bold shadow">
          RJ
          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-slate-950 bg-emerald-400" />
        </div>
        <div className="text-left">
          <div className="text-xs font-semibold">Ramesh Ji</div>
          <div className="text-[11px] text-emerald-300">Open Store Chat</div>
        </div>
        {cart.length > 0 && (
          <span className="ml-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">
            ₹{total}
          </span>
        )}
      </motion.button>
    );
  }

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35 }}
      className={`fixed z-30 flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950/70 text-slate-100 shadow-2xl backdrop-blur-xl transition-all ${
        isMaximized
          ? 'inset-4 sm:inset-6 sm:left-auto sm:w-[480px]'
          : 'bottom-3 right-3 left-3 h-[52vh] sm:left-auto sm:inset-y-0 sm:my-auto sm:right-5 sm:h-[78vh] sm:max-h-[650px] sm:w-[375px]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-4 py-3">
        <div className="flex items-center gap-3">
          {/* Shopkeeper Profile Picture */}
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/40 bg-gradient-to-br from-amber-500 to-red-800 text-sm font-bold text-amber-50 shadow-inner">
            <span>RJ</span>
            <span
              className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-slate-950 ${
                isListening
                  ? 'animate-ping bg-emerald-400'
                  : 'bg-emerald-400'
              }`}
            />
          </div>
          <div>
            <h2 className="text-sm font-semibold leading-tight text-white">
              Ramesh Ji
            </h2>
            <p className="text-[11px] text-emerald-300/90">{statusLabel}</p>
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleMute}
            title={isMuted ? 'Unmute shopkeeper voice' : 'Mute shopkeeper voice'}
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            {isMuted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleClear}
            title="Clear conversation"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setMaximized(!isMaximized)}
            title={isMaximized ? 'Restore size' : 'Maximize chat'}
            className="hidden rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white sm:inline-flex"
          >
            {isMaximized ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title="Minimize chat"
            className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            —
          </button>
        </div>
      </div>

      {/* Live Basket Summary Strip (only shown when items added) */}
      {cart.length > 0 && (
        <div className="flex items-center justify-between border-b border-white/10 bg-amber-500/10 px-4 py-1.5 text-xs text-amber-200">
          <div className="flex items-center gap-1.5 truncate">
            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">
              {cart.map((c) => `${c.quantity}× ${c.name}`).join(', ')}
            </span>
          </div>
          <span className="ml-2 shrink-0 font-semibold text-amber-300">
            ₹{total}
          </span>
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 scrollbar-thin">
        <AnimatePresence initial={false}>
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow ${
                    isUser
                      ? 'rounded-br-sm bg-amber-600/90 text-white'
                      : 'rounded-bl-sm border border-white/10 bg-white/10 text-slate-100'
                  }`}
                >
                  {msg.content}
                </div>
                <span
                  suppressHydrationWarning
                  className="mt-1 px-1 text-[10px] text-slate-400"
                >
                  {msg.timestamp}
                </span>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* Typing Indicator */}
        {isThinking && (
          <div className="flex items-start">
            <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-white/10 bg-white/10 px-3.5 py-2.5">
              {[0, 1, 2].map((dot) => (
                <motion.span
                  key={dot}
                  className="h-1.5 w-1.5 rounded-full bg-amber-300"
                  animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                  transition={{
                    duration: 0.7,
                    repeat: Infinity,
                    delay: dot * 0.15,
                  }}
                />
              ))}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Error Banner (API or Mic) */}
      {(apiError || micError) && (
        <div className="mx-3 mb-2 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>{apiError || micError}</span>
        </div>
      )}

      {/* Live Listening Indicator */}
      {isListening && (
        <div className="mx-3 mb-2 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-200">
          <span className="font-medium">Listening... speak now</span>
          <ListeningWaveform />
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={handleSendMessage}
        className="flex items-end gap-2 border-t border-white/10 bg-white/5 p-3"
      >
        <button
          type="button"
          onClick={toggleListening}
          disabled={!isSttSupported}
          title={
            !isSttSupported
              ? 'Speech recognition unavailable in this browser — use text chat'
              : isListening
                ? 'Stop listening'
                : 'Speak to shopkeeper'
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            !isSttSupported
              ? 'cursor-not-allowed border-white/5 bg-white/5 text-slate-500'
              : isListening
                ? 'border-emerald-400/50 bg-emerald-500/25 text-emerald-300 shadow-lg shadow-emerald-500/20'
                : 'border-white/10 bg-white/10 text-slate-200 hover:bg-white/20'
          }`}
        >
          {isListening ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
        </button>

        <textarea
          ref={textareaRef}
          rows={1}
          value={draftInput}
          onChange={(e) => setDraftInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSendMessage();
            }
          }}
          placeholder={
            isListening ? 'Listening... edit text anytime' : 'Ask for atta, milk, dal...'
          }
          className="min-h-[36px] max-h-28 flex-1 resize-none overflow-y-auto rounded-xl border border-white/10 bg-slate-900/60 px-3 py-2 text-sm leading-snug text-white placeholder-slate-400 outline-none transition focus:border-amber-400/60 scrollbar-thin"
        />

        <button
          type="submit"
          disabled={!draftInput.trim() || isThinking}
          title="Send message"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white transition hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </motion.aside>
  );
};
