'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { getProductFetchTask } from '@/lib/storeLocations';
import { AnimationState, BagState, CartItem, ChatMessage, FetchTask } from '@/types/shop';

export const WELCOME_MESSAGE =
  'Hello! Welcome to our Kariyana Store. 😊 What would you like to buy today?';

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome-msg',
    role: 'assistant',
    content: WELCOME_MESSAGE,
    timestamp: 'Just now',
  };
}

function generateSessionId(): string {
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

interface ShopStoreState {
  sessionId: string;
  messages: ChatMessage[];
  cart: CartItem[];
  total: number;
  animationState: AnimationState;
  lipSyncAmplitude: number;
  isMuted: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  draftInput: string;
  hasGreeted: boolean;

  // Shopkeeper physical fetch & bag handover state
  fetchTask: FetchTask | null;
  tableItems: number[];
  bagState: BagState;

  addMessage: (role: 'user' | 'assistant', content: string) => void;
  setCartState: (cart: CartItem[], total: number) => void;
  setAnimationState: (state: AnimationState) => void;
  setLipSyncAmplitude: (amp: number) => void;
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
  setListening: (listening: boolean) => void;
  setSpeaking: (speaking: boolean) => void;
  setThinking: (thinking: boolean) => void;
  setMinimized: (minimized: boolean) => void;
  setMaximized: (maximized: boolean) => void;
  setDraftInput: (text: string) => void;
  setHasGreeted: (greeted: boolean) => void;
  triggerFetchProduct: (productId: number) => void;
  completeFetchTask: () => void;
  setBagState: (bagState: BagState) => void;
  triggerHandover: () => void;
  clearConversation: () => void;
}

export const useShopStore = create<ShopStoreState>()(
  persist(
    (set) => ({
      sessionId: generateSessionId(),
      messages: [createWelcomeMessage()],
      cart: [],
      total: 0,
      animationState: 'greeting',
      lipSyncAmplitude: 0,
      isMuted: false,
      isListening: false,
      isSpeaking: false,
      isThinking: false,
      isMinimized: true,
      isMaximized: false,
      draftInput: '',
      hasGreeted: false,
      fetchTask: null,
      tableItems: [],
      bagState: 'none',

      addMessage: (role, content) =>
        set((state) => ({
          messages: [
            ...state.messages,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              role,
              content,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
          ],
        })),

      setCartState: (cart, total) => set({ cart, total }),
      setAnimationState: (animationState) => set({ animationState }),
      setLipSyncAmplitude: (lipSyncAmplitude) => set({ lipSyncAmplitude }),
      setMuted: (isMuted) => set({ isMuted }),
      toggleMute: () => set((s) => ({ isMuted: !s.isMuted })),
      setListening: (isListening) => set({ isListening }),
      setSpeaking: (isSpeaking) => set({ isSpeaking }),
      setThinking: (isThinking) => set({ isThinking }),
      setMinimized: (isMinimized) =>
        set({ isMinimized, isMaximized: isMinimized ? false : undefined }),
      setMaximized: (isMaximized) =>
        set({ isMaximized, isMinimized: isMaximized ? false : undefined }),
      setDraftInput: (draftInput) => set({ draftInput }),
      setHasGreeted: (hasGreeted) => set({ hasGreeted }),

      triggerFetchProduct: (productId) =>
        set({
          fetchTask: getProductFetchTask(productId),
          animationState: 'walking',
        }),

      completeFetchTask: () =>
        set((state) => ({
          tableItems: state.fetchTask
            ? [...state.tableItems, state.fetchTask.productId]
            : state.tableItems,
          fetchTask: null,
          animationState: state.isSpeaking ? 'speaking' : 'idle',
        })),

      setBagState: (bagState) => set({ bagState }),

      triggerHandover: () =>
        set({
          tableItems: [],
          bagState: 'handed_over',
          animationState: 'handover',
        }),

      clearConversation: () =>
        set({
          sessionId: generateSessionId(),
          messages: [createWelcomeMessage()],
          cart: [],
          total: 0,
          animationState: 'greeting',
          lipSyncAmplitude: 0,
          isThinking: false,
          draftInput: '',
          fetchTask: null,
          tableItems: [],
          bagState: 'none',
        }),
    }),
    {
      name: 'kariyana-store-session',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        sessionId: state.sessionId,
        messages: state.messages,
        cart: state.cart,
        total: state.total,
      }),
    }
  )
);
