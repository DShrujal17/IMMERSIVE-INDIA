"use client";

import { useCallback, useEffect, useState } from "react";

const PREFERRED_MALE_VOICES = [
  "microsoft prabhat",
  "microsoft ravi",
  "microsoft madhur",
  "microsoft hemant",
  "google uk english male",
  "microsoft david",
  "microsoft mark",
  "daniel",
  "guy",
  "james",
  "george",
  "male",
];

const FEMALE_VOICE_HINTS = [
  "swara",
  "heera",
  "kalpana",
  "neerja",
  "priya",
  "lekha",
  "female",
  "zira",
  "hazel",
  "susan",
  "aria",
  "jenny",
  "google हिन्दी",
  "google us english",
];

function pickConsistentMaleVoice(
  voices: SpeechSynthesisVoice[]
): { voice: SpeechSynthesisVoice | null; isKnownMale: boolean } {
  if (voices.length === 0) {
    return { voice: null, isKnownMale: false };
  }

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -999;
  let bestIsMale = false;

  for (const voice of voices) {
    const nameLower = voice.name.toLowerCase();
    const langLower = voice.lang.toLowerCase();

    // Only consider English or Indian voices that can speak Latin/Hinglish & English cleanly
    if (!langLower.startsWith("en") && !langLower.startsWith("hi-in")) {
      continue;
    }

    const maleRank = PREFERRED_MALE_VOICES.findIndex((hint) =>
      nameLower.includes(hint)
    );
    const isFemale = FEMALE_VOICE_HINTS.some((hint) =>
      nameLower.includes(hint)
    );

    let score = 0;
    if (maleRank !== -1) {
      score += 200 - maleRank * 10;
    }
    if (langLower === "en-in") score += 25;
    else if (langLower.startsWith("en")) score += 15;
    if (isFemale) score -= 200;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
      bestIsMale = maleRank !== -1 && !isFemale;
    }
  }

  return { voice: bestVoice, isKnownMale: bestIsMale };
}

export function useSpeechSynthesis() {
  const [isSupported, setIsSupported] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const supported = "speechSynthesis" in window;
    setIsSupported(supported);
    if (!supported) return;

    window.speechSynthesis.getVoices();
    const onVoicesChanged = () => {
      window.speechSynthesis.getVoices();
    };
    window.speechSynthesis.addEventListener?.("voiceschanged", onVoicesChanged);

    return () => {
      try {
        window.speechSynthesis.removeEventListener?.(
          "voiceschanged",
          onVoicesChanged
        );
        window.speechSynthesis?.cancel();
      } catch {
        // Ignore
      }
    };
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (
        isMuted ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        return;
      }
      const cleaned = text.replace(/₹\s*/g, "rupees ").trim();
      if (!cleaned) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.rate = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const { voice, isKnownMale } = pickConsistentMaleVoice(voices);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = "en-IN";
      }
      utterance.pitch = isKnownMale ? 0.95 : 0.78;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [isMuted]
  );

  return {
    isSupported,
    isSpeaking,
    isMuted,
    setIsMuted,
    speak,
    stopSpeaking,
  };
}
