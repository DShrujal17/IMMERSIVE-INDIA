import dns from 'node:dns';
import { NextRequest, NextResponse } from 'next/server';
import { applyCartUpdates, CartUpdateInstruction } from '@/lib/inventory';
import { buildSystemInstruction } from '@/lib/systemPrompt';
import { ChatApiRequest } from '@/types/shop';

// Prevent 60-120s IPv6 connection timeout delays on Windows Node.js fetch
dns.setDefaultResultOrder('ipv4first');

const PREFERRED_MODELS = [
  process.env.GEMINI_MODEL,
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
].filter((m): m is string => Boolean(m && m.trim()));

const globalForGemini = globalThis as unknown as {
  __geminiWorkingModel?: string | null;
};

interface GeminiStructuredOutput {
  reply?: string;
  cartUpdates?: CartUpdateInstruction[];
  paymentConfirmed?: boolean;
}

interface GeminiModelInfo {
  name?: string;
  supportedGenerationMethods?: string[];
}

function parseGeminiJson(rawText: string): GeminiStructuredOutput {
  const trimmed = rawText.trim();
  const withoutFence = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(withoutFence) as GeminiStructuredOutput;
    if (parsed && typeof parsed.reply === 'string') {
      return parsed;
    }
  } catch {
    const match = withoutFence.match(/"reply"\s*:\s*"([\s\S]*?)(?:"|$)/);
    if (match && match[1]) {
      return {
        reply: match[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').trim(),
        cartUpdates: [],
      };
    }
  }

  return { reply: withoutFence, cartUpdates: [] };
}

async function discoverFlashModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: GeminiModelInfo[] };
    const models = data.models ?? [];

    return models
      .filter((m) => {
        const name = (m.name ?? '').toLowerCase();
        return (
          name.includes('flash') &&
          !name.includes('image') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('thinking') &&
          !name.includes('robotics') &&
          !name.includes('computer') &&
          m.supportedGenerationMethods?.includes('generateContent')
        );
      })
      .map((m) => m.name!.replace(/^models\//, ''))
      .sort((a, b) => {
        // Prioritize flash-lite models first for lowest latency
        const aLite = a.includes('lite') ? 1 : 0;
        const bLite = b.includes('lite') ? 1 : 0;
        if (aLite !== bLite) return bLite - aLite;
        return b.localeCompare(a);
      });
  } catch {
    return [];
  }
}

async function callGeminiModel(
  model: string,
  apiKey: string,
  systemInstruction: string,
  contents: Array<{ role: string; parts: Array<{ text: string }> }>,
  useThinkingZero = true
) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const generationConfig: Record<string, unknown> = {
    temperature: 0.6,
    maxOutputTokens: 2048,
    responseMimeType: 'application/json',
  };

  if (useThinkingZero) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents,
      generationConfig,
    }),
  });
}

function detectMessageLanguage(text: string): 'english' | 'hindi' {
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hindi';
  }
  const hindiWords =
    /\b(bhaiya|bhai|didi|namak|chawal|doodh|daal|kitna|kitne|dena|dijiye|de do|le lo|lijiye|chahiye|nahin|nahi|haan|kya|aur|kuch|kuchh|rupaye|rupay|aapke|aapka|aapki|mere|mujhe|ek|teen|paise|kar diya|kar do|wala|batao|bataiye|hai|hain|hua|hue|paas|sakta|sakte|namaste|dhanyawad|shukriya|ji|abhi|bas)\b/i;
  return hindiWords.test(text) ? 'hindi' : 'english';
}

export async function POST(req: NextRequest) {
  const reqStart = Date.now();
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured. Please add your free Google Gemini API key to .env.local.',
        },
        { status: 500 }
      );
    }

    const body = (await req.json()) as ChatApiRequest;
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const incomingCart = Array.isArray(body.cart) ? body.cart : [];

    if (messages.length === 0) {
      return NextResponse.json(
        { error: 'No messages provided.' },
        { status: 400 }
      );
    }

    const latestUserText =
      [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const targetLanguage = detectMessageLanguage(latestUserText);

    const initialState = applyCartUpdates(incomingCart, []);
    const systemInstruction = buildSystemInstruction(
      initialState.cart,
      initialState.total,
      targetLanguage
    );

    const recentMessages = messages.slice(-14);
    const contents = recentMessages.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    }));

    const tried = new Set<string>();
    const cached = globalForGemini.__geminiWorkingModel;
    const queue = Array.from(
      new Set(cached ? [cached, ...PREFERRED_MODELS] : PREFERRED_MODELS)
    );
    let discovered = false;
    let lastErrorStatus = 500;
    let lastErrorMessage = 'Unable to reach Gemini API.';

    while (queue.length > 0) {
      const model = queue.shift()!;
      if (tried.has(model)) continue;
      tried.add(model);

      let response = await callGeminiModel(
        model,
        apiKey,
        systemInstruction,
        contents,
        true
      );

      if (response.status === 400) {
        response = await callGeminiModel(
          model,
          apiKey,
          systemInstruction,
          contents,
          false
        );
      }

      if (response.ok) {
        globalForGemini.__geminiWorkingModel = model;
        const data = await response.json();
        const rawText =
          data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

        console.log(
          `[Chat API] model=${model} duration=${Date.now() - reqStart}ms`
        );

        if (!rawText) {
          lastErrorStatus = 502;
          lastErrorMessage = 'Empty response from AI shopkeeper.';
          continue;
        }

        const parsed = parseGeminiJson(rawText);
        const updates = Array.isArray(parsed.cartUpdates) ? parsed.cartUpdates : [];
        const addedProductIds = updates
          .filter((u) => (u.action === 'add' || u.action === 'set') && u.quantity > 0)
          .map((u) => u.productId);

        const paymentConfirmed =
          Boolean(parsed.paymentConfirmed) && incomingCart.length > 0;

        const updatedState = paymentConfirmed
          ? { cart: [], total: 0 }
          : applyCartUpdates(incomingCart, updates);

        let reply = (parsed.reply || '').trim();
        if (!reply) {
          reply = 'Sorry, could you please repeat that?';
        }

        const lastUserMsg =
          messages[messages.length - 1]?.content.toLowerCase() ?? '';
        if (
          !paymentConfirmed &&
          updatedState.cart.length > 0 &&
          (lastUserMsg.includes('total') || lastUserMsg.includes('bill')) &&
          !reply.includes(`₹${updatedState.total}`)
        ) {
          const itemSummary = updatedState.cart
            .map((c) => `${c.quantity} ${c.name}`)
            .join(', ');
          reply = `Your total is ₹${updatedState.total} for ${itemSummary}.`;
        }

        return NextResponse.json({
          reply,
          cart: updatedState.cart,
          total: updatedState.total,
          addedProductIds,
          paymentConfirmed,
        });
      }

      lastErrorStatus = response.status;
      const errBody = await response.text().catch(() => '');
      lastErrorMessage = `Gemini API error (${response.status}): ${errBody.slice(0, 220)}`;

      if (model === globalForGemini.__geminiWorkingModel) {
        globalForGemini.__geminiWorkingModel = null;
      }

      if (response.status === 401 || response.status === 403) {
        break;
      }

      if (response.status === 404 && !discovered) {
        discovered = true;
        const availableFlash = await discoverFlashModels(apiKey);
        for (const m of availableFlash) {
          if (!tried.has(m)) queue.push(m);
        }
      }
    }

    if (lastErrorStatus === 429) {
      return NextResponse.json(
        {
          error:
            'Too many requests right now (free-tier rate limit). Please wait a few seconds and try again.',
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: lastErrorMessage },
      { status: lastErrorStatus }
    );
  } catch (error) {
    console.error('Chat API error:', error);
    return NextResponse.json(
      { error: 'Something went wrong while talking to the shopkeeper.' },
      { status: 500 }
    );
  }
}
