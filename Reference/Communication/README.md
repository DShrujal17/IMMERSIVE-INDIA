# Shree Ganesh Kariyana Store — 3D AI Shopkeeper

An interactive 3D virtual Indian Kariyana (grocery) store built with **Next.js (App Router)**, **React Three Fiber / Three.js**, **Tailwind CSS**, **Framer Motion**, **Web Speech API**, and **Google Gemini API (Free Tier)**.

## Features

- **Interactive 3D Store & Shopkeeper (`Ramesh Ji`)**
  - Warm neighborhood Kariyana store interior with stocked shelves, wooden counter, candy jar, weighing scale, and `OrbitControls` navigation.
  - Procedural articulated 3D shopkeeper with 5 smooth animation states: **Idle**, **Greeting**, **Listening**, **Thinking**, and **Speaking**.
  - Natural blinking, breathing, camera look-at tracking, hand gestures, and audio-synchronized lip movement.
- **Floating Glassmorphism Chatbot**
  - Positioned on the right side of the shopkeeper with shopkeeper badge, online status, minimize/maximize, clear chat, typing indicator, and live basket total.
- **Voice-to-Text & Text-to-Voice (Free Browser APIs)**
  - **STT**: Web Speech API (`en-IN`) converts speech into editable text with an animated listening waveform and graceful fallback if unsupported or denied.
  - **TTS**: `window.speechSynthesis` prefers a natural male Indian English (`en-IN`) voice, syncs mouth animation, and supports mute/interrupt.
  - Anti-feedback protection prevents the microphone from capturing the shopkeeper's own voice.
- **AI Shopkeeper Backend (`/api/chat`)**
  - Uses Google Gemini free-tier Flash / Flash-Lite models (`gemini-2.5-flash` with automatic fallback).
  - Grounded in `src/data/products.json` across 10 Indian grocery categories.
  - Programmatic basket & total calculation in `src/lib/inventory.ts` with per-tab `sessionStorage` persistence.

## Setup & Configuration

1. **Install Node.js (v18+ or v20+)** if not already installed: https://nodejs.org/
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. **Configure your free Google Gemini API key:**
   - Get a free API key from [Google AI Studio](https://aistudio.google.com/apikey).
   - Copy `.env.example` to `.env.local`:
     ```bash
     cp .env.example .env.local
     ```
   - Set `GEMINI_API_KEY` in `.env.local`:
     ```env
     GEMINI_API_KEY=your_actual_api_key_here
     GEMINI_MODEL=gemini-2.5-flash
     ```
4. **Run the development server:**
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000) in Chrome or Edge (recommended for best Web Speech API STT/TTS support).
