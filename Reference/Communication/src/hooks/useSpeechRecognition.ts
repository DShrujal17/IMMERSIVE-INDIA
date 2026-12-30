'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useShopStore } from '@/store/useShopStore';

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((ev: Event) => void) | null;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEvent) => void) | null;
  onend: ((ev: Event) => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  }
}

export function useSpeechRecognition(onStopSpeaking?: () => void) {
  const [isSupported, setIsSupported] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const isListening = useShopStore((s) => s.isListening);
  const isSpeaking = useShopStore((s) => s.isSpeaking);
  const setListening = useShopStore((s) => s.setListening);
  const setDraftInput = useShopStore((s) => s.setDraftInput);
  const setAnimationState = useShopStore((s) => s.setAnimationState);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    setIsSupported(Boolean(SpeechRec));
  }, []);

  // Prevent microphone from capturing the shopkeeper's own voice
  useEffect(() => {
    if (isSpeaking && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
      setListening(false);
    }
  }, [isSpeaking, setListening]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setListening(false);
    const { isSpeaking: speaking, isThinking: thinking } = useShopStore.getState();
    if (!speaking && !thinking) {
      setAnimationState('idle');
    }
  }, [setAnimationState, setListening]);

  const startListening = useCallback(() => {
    if (typeof window === 'undefined') return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMicError('Voice input is not supported in this browser. Please type your message.');
      return;
    }

    // Interrupt shopkeeper speech before opening microphone
    if (onStopSpeaking) {
      onStopSpeaking();
    }

    setMicError(null);

    try {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-IN';

      let finalTranscript = useShopStore.getState().draftInput
        ? `${useShopStore.getState().draftInput.trim()} `
        : '';

      recognition.onstart = () => {
        setListening(true);
        setAnimationState('listening');
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalTranscript += `${text.trim()} `;
          } else {
            interim += text;
          }
        }
        setDraftInput(`${finalTranscript}${interim}`.trimStart());
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicError('Microphone permission denied. Please allow mic access or type below.');
        } else if (event.error === 'audio-capture') {
          setMicError('No microphone found. Please check your audio device.');
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setMicError(`Voice recognition error (${event.error}). You can type instead.`);
        }
        setListening(false);
        setAnimationState('idle');
      };

      recognition.onend = () => {
        setListening(false);
        const { isSpeaking: speaking, isThinking: thinking } = useShopStore.getState();
        if (!speaking && !thinking) {
          setAnimationState('idle');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setMicError('Could not start microphone. Please use text chat.');
      setListening(false);
      setAnimationState('idle');
    }
  }, [onStopSpeaking, setAnimationState, setDraftInput, setListening]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  return {
    isSupported,
    isListening,
    micError,
    clearMicError: () => setMicError(null),
    startListening,
    stopListening,
    toggleListening,
  };
}
