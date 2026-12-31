/**
 * Immersive India — Browser Voice Recognition Module
 * Uses Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 * Supports Indian English (en-IN), Hindi (hi-IN), and Gujarati (gu-IN).
 * Handles permissions, unsupported browsers, network errors, and
 * prevents speaking over the customer (auto-cancels speechSynthesis).
 */
export class VoiceController {
  constructor(callbacks = {}) {
    this.onState = callbacks.onState || (() => {});
    this.onInterim = callbacks.onInterim || (() => {});
    this.onFinal = callbacks.onFinal || (() => {});
    this.onError = callbacks.onError || (() => {});

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supported = Boolean(SR);
    this.listening = false;
    this.lang = "en-IN";
    this.rec = null;

    if (this.supported) {
      this.rec = new SR();
      this.rec.continuous = false;
      this.rec.interimResults = true;
      this.rec.maxAlternatives = 1;
      this.rec.lang = this.lang;

      this.rec.onstart = () => {
        this.listening = true;
        this.onState("listening", "Listening… speak naturally");
      };

      this.rec.onresult = (evt) => {
        let interim = "";
        let finalText = "";
        for (let i = evt.resultIndex; i < evt.results.length; i++) {
          const transcript = evt.results[i][0].transcript;
          if (evt.results[i].isFinal) finalText += transcript;
          else interim += transcript;
        }
        if (interim) this.onInterim(interim.trim());
        if (finalText) {
          this.onState("processing", "Understanding your request…");
          this.onFinal(finalText.trim());
        }
      };

      this.rec.onerror = (evt) => {
        this.listening = false;
        const msgMap = {
          "not-allowed": "Microphone permission denied. Allow mic access in your browser.",
          "no-speech": "No speech detected. Try speaking a bit closer to the mic.",
          "network": "Speech recognition network error. Check your connection.",
          "audio-capture": "No microphone found on this device.",
        };
        const msg = msgMap[evt.error] || `Voice error: ${evt.error}`;
        this.onState("error", msg);
        this.onError(msg);
      };

      this.rec.onend = () => {
        this.listening = false;
        this.onState("idle", "Ready");
      };
    }
  }

  setLang(langCode) {
    this.lang = langCode || "en-IN";
    if (this.rec) this.rec.lang = this.lang;
  }

  toggle() {
    if (!this.supported) {
      this.onError("Voice recognition is not supported in this browser. Try Chrome or Edge.");
      return false;
    }
    if (this.listening) {
      this.stop();
      return false;
    }
    // Never talk over the customer!
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch (_) {}
    try {
      this.rec.lang = this.lang;
      this.rec.start();
      return true;
    } catch (err) {
      this.onError("Could not start microphone. Please try again.");
      return false;
    }
  }

  stop() {
    if (this.rec && this.listening) {
      try { this.rec.stop(); } catch (_) {}
    }
  }
}
