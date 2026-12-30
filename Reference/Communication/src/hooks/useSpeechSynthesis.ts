'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useShopStore } from '@/store/useShopStore';

const PRONUNCIATION_MAP: Array<[RegExp, string]> = [
  [/₹\s*(\d+)/g, '$1 rupees'],
  [/\b(\d+)\s*kg\b/gi, '$1 kilo'],
  [/\b(\d+)\s*ml\b/gi, '$1 M L'],
  [/\b(\d+)\s*g\b/gi, '$1 grams'],
  [/\bparle-g\b/gi, 'Parlay Jee'],
  [/\baashirvaad\b/gi, 'Aa-sheer-vaad'],
  [/\batta\b/gi, 'aa-taa'],
  [/\bbesan\b/gi, 'bay-sun'],
  [/\bbhaiya\b/gi, 'bhai-yaa'],
  [/\bchawal\b/gi, 'chaa-wul'],
  [/\bhaldi\b/gi, 'hul-dee'],
  [/\bkariyana\b/gi, 'kir-yaa-naa'],
  [/\bkirana\b/gi, 'kir-aa-naa'],
  [/\brupaye\b/gi, 'ru-pay'],
  [/\brupay\b/gi, 'ru-pay'],
  [/\bchahiye\b/gi, 'chaa-hee-yay'],
  [/\bkaun\b/gi, 'kawn'],
  [/\bkitne\b/gi, 'kit-nay'],
  [/\btoor\b/gi, 'tuar'],
  [/\bmasala\b/gi, 'ma-saa-laa'],
  [/\bpaneer\b/gi, 'pa-neer'],
  [/\bbhujia\b/gi, 'bhu-ji-yaa'],
  [/\bnamak\b/gi, 'na-muk'],
  [/\belaichi\b/gi, 'il-ai-chee'],
  [/\bhaan\b/gi, 'haan'],
  [/\bnahi\b/gi, 'na-hee'],
  [/\bji\b/gi, 'jee'],
  [/\bhai\b/gi, 'hay'],
  [/\bhain\b/gi, 'hain'],
  [/\bmein\b/gi, 'may'],
  [/\baur\b/gi, 'awr'],
  [/\bkya\b/gi, 'kyaa'],
  [/\bhamare\b/gi, 'ha-maa-ray'],
  [/\baapko\b/gi, 'aap-ko'],
  [/\baapka\b/gi, 'aap-kaa'],
  [/\baapki\b/gi, 'aap-kee'],
  [/\baapke\b/gi, 'aap-kay'],
  [/\bjisme\b/gi, 'jis-may'],
  [/\bpaas\b/gi, 'paass'],
  [/\bdiya\b/gi, 'di-yaa'],
  [/\bde do\b/gi, 'day doh'],
  [/\ble lo\b/gi, 'lay loh'],
  [/\blijiye\b/gi, 'lee-ji-yay'],
  [/\bdijiye\b/gi, 'dee-ji-yay'],
  [/\bbataiye\b/gi, 'ba-taa-ee-yay'],
  [/\bbatao\b/gi, 'ba-taa-oh'],
  [/\braha\b/gi, 'ra-haa'],
  [/\brahe\b/gi, 'ra-hay'],
  [/\bhua\b/gi, 'hu-aa'],
  [/\bhue\b/gi, 'hu-ay'],
  [/\bkuch\b/gi, 'kuchh'],
  [/\bdono\b/gi, 'do-no'],
  [/\bbilkul\b/gi, 'bil-kul'],
  [/\bzaroor\b/gi, 'za-roor'],
  [/\bjayega\b/gi, 'jaa-yay-gaa'],
  [/\bmilega\b/gi, 'mi-lay-gaa'],
  [/\bkitna\b/gi, 'kit-naa'],
  [/\bwala\b/gi, 'waa-laa'],
  [/\bdaal\b/gi, 'daal'],
  [/\bchai\b/gi, 'chaay'],
  [/\barrey?\b/gi, 'a-ray'],
  [/\bnamaste\b/gi, 'na-mas-tay'],
  [/\bdhanyawad\b/gi, 'dhan-ya-vaad'],
];

const DEVANAGARI_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f',
};

/**
 * Transliterates Devanagari Hindi into phonetic Hinglish so a male en-IN
 * voice can speak Hindi naturally when no male hi-IN voice is installed.
 */
function transliterateDevanagariToHinglish(input: string): string {
  let out = '';
  const chars = Array.from(input);

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1] ?? '';

    if (ch === '।') {
      out += '. ';
      continue;
    }
    if (ch === 'ं' || ch === 'ँ') {
      out += 'n';
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    if (ch === '्' || ch === '़') {
      continue;
    }
    if (DEVANAGARI_VOWELS[ch]) {
      out += DEVANAGARI_VOWELS[ch];
      continue;
    }
    if (DEVANAGARI_MATRAS[ch]) {
      out += DEVANAGARI_MATRAS[ch];
      continue;
    }

    // Handle nukta combinations like ज़, फ़, ड़
    const twoChar = next === '़' ? ch + next : ch;
    const cons = DEVANAGARI_CONSONANTS[twoChar] ?? DEVANAGARI_CONSONANTS[ch];
    if (cons) {
      if (next === '़') i++;
      const afterCons = chars[i + 1] ?? '';
      out += cons;
      const hasExplicitVowelOrHalant =
        afterCons === '्' || Boolean(DEVANAGARI_MATRAS[afterCons]);
      const isWordEnd =
        !afterCons || /[\s.,!?;:()"'-]/.test(afterCons);
      if (!hasExplicitVowelOrHalant && !isWordEnd) {
        out += 'a';
      }
      continue;
    }

    out += ch;
  }

  return out;
}

function cleanTextForSpeech(text: string, transliterateHindi: boolean): string {
  let cleaned = text
    .replace(/[*_`#]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (transliterateHindi && /[\u0900-\u097F]/.test(cleaned)) {
    cleaned = transliterateDevanagariToHinglish(cleaned);
  }

  for (const [pattern, replacement] of PRONUNCIATION_MAP) {
    cleaned = cleaned.replace(pattern, replacement);
  }

  return cleaned.replace(/\s+/g, ' ').trim();
}

const FEMALE_HINTS = [
  'female',
  'woman',
  'neerja',
  'heera',
  'kalpana',
  'swara',
  'lekha',
  'veena',
  'zira',
  'hazel',
  'susan',
  'samantha',
  'karen',
  'moira',
  'tessa',
  'google हिन्दी',
];

const MALE_HINTS = [
  'ravi',
  'prabhat',
  'hemant',
  'madhur',
  'arjun',
  'david',
  'mark',
  'george',
  'daniel',
  'male',
  'man',
];

function isFemaleVoice(v: SpeechSynthesisVoice): boolean {
  const name = v.name.toLowerCase();
  return FEMALE_HINTS.some((f) => name.includes(f));
}

function isMaleVoice(v: SpeechSynthesisVoice): boolean {
  const name = v.name.toLowerCase();
  return MALE_HINTS.some((m) => name.includes(m)) && !isFemaleVoice(v);
}

export function hasMaleHindiVoice(voices: SpeechSynthesisVoice[]): boolean {
  return voices.some(
    (v) =>
      v.lang.toLowerCase().replace('_', '-').startsWith('hi-in') &&
      isMaleVoice(v)
  );
}

function selectVoiceForText(
  voices: SpeechSynthesisVoice[],
  text: string
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const hasHindiScript = /[\u0900-\u097F]/.test(text);
  if (hasHindiScript) {
    const hiMale = voices.find(
      (v) =>
        v.lang.toLowerCase().replace('_', '-').startsWith('hi-in') &&
        isMaleVoice(v)
    );
    if (hiMale) return hiMale;
  }

  const enInVoices = voices.filter((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith('en-in')
  );

  // 1. Prefer en-IN male voice
  const preferredEnInMale = enInVoices.find((v) => isMaleVoice(v));
  if (preferredEnInMale) return preferredEnInMale;

  // 2. Fallback to any non-female en-IN voice
  const neutralEnIn = enInVoices.find((v) => !isFemaleVoice(v));
  if (neutralEnIn) return neutralEnIn;

  // 3. Any English male voice
  const enMale = voices.find(
    (v) => v.lang.toLowerCase().startsWith('en') && isMaleVoice(v)
  );
  if (enMale) return enMale;

  // 4. Any non-female English voice
  const nonFemaleEn = voices.find(
    (v) => v.lang.toLowerCase().startsWith('en') && !isFemaleVoice(v)
  );
  if (nonFemaleEn) return nonFemaleEn;

  return voices[0];
}

export function useSpeechSynthesis() {
  const [isTtsSupported, setIsTtsSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const pulseTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isMuted = useShopStore((s) => s.isMuted);
  const setSpeaking = useShopStore((s) => s.setSpeaking);
  const setAnimationState = useShopStore((s) => s.setAnimationState);
  const setLipSyncAmplitude = useShopStore((s) => s.setLipSyncAmplitude);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    setIsTtsSupported(true);

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) {
        setVoices(list);
      }
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const clearPulse = useCallback(() => {
    if (pulseTimerRef.current) {
      clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    setLipSyncAmplitude(0);
  }, [setLipSyncAmplitude]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    clearPulse();
    setSpeaking(false);
    const { isListening, isThinking } = useShopStore.getState();
    if (!isListening && !isThinking) {
      setAnimationState('idle');
    }
  }, [clearPulse, setAnimationState, setSpeaking]);

  const speak = useCallback(
    (text: string) => {
      if (isMuted || !isTtsSupported || typeof window === 'undefined') {
        return;
      }

      const liveVoices =
        voices.length > 0 ? voices : window.speechSynthesis.getVoices();
      const canSpeakMaleHindi = hasMaleHindiVoice(liveVoices);
      const spokenText = cleanTextForSpeech(text, !canSpeakMaleHindi);
      if (!spokenText) return;

      try {
        window.speechSynthesis.cancel();
        clearPulse();

        const utterance = new SpeechSynthesisUtterance(spokenText);
        const voice = selectVoiceForText(liveVoices, spokenText);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        } else {
          utterance.lang = 'en-IN';
        }
        utterance.rate = 0.94;
        utterance.pitch = 0.92;

        utterance.onstart = () => {
          setSpeaking(true);
          setAnimationState('speaking');
          // Smooth fallback syllable pulse for lip sync
          pulseTimerRef.current = setInterval(() => {
            const amp = 0.35 + Math.random() * 0.55;
            setLipSyncAmplitude(amp);
          }, 110);
        };

        utterance.onboundary = () => {
          setLipSyncAmplitude(0.85);
        };

        utterance.onend = () => {
          clearPulse();
          setSpeaking(false);
          const { isListening, animationState } = useShopStore.getState();
          if (
            animationState !== 'walking' &&
            animationState !== 'picking' &&
            animationState !== 'handover'
          ) {
            setAnimationState(isListening ? 'listening' : 'idle');
          }
        };

        utterance.onerror = () => {
          clearPulse();
          setSpeaking(false);
          setAnimationState('idle');
        };

        window.speechSynthesis.speak(utterance);
      } catch {
        clearPulse();
        setSpeaking(false);
        setAnimationState('idle');
      }
    },
    [
      clearPulse,
      isMuted,
      isTtsSupported,
      setAnimationState,
      setLipSyncAmplitude,
      setSpeaking,
      voices,
    ]
  );

  // Stop audio immediately if user mutes
  useEffect(() => {
    if (isMuted) {
      stopSpeaking();
    }
  }, [isMuted, stopSpeaking]);

  const supportsMaleHindi = hasMaleHindiVoice(
    voices.length > 0
      ? voices
      : typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis.getVoices()
        : []
  );

  return {
    isTtsSupported,
    supportsMaleHindi,
    speak,
    stopSpeaking,
  };
}
