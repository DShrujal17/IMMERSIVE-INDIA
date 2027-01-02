import dns from "node:dns";
import { NextRequest, NextResponse } from "next/server";

// Prevent IPv6 timeout delays on Windows Node.js fetch
dns.setDefaultResultOrder("ipv4first");

export const dynamic = "force-dynamic";

interface ChatProductContext {
  id: string;
  name: string;
  brand?: string;
  category?: string;
  packageSize?: string;
  description?: string;
  price: string;
  availableQuantity?: number;
  discountPercent?: number;
  offerLabel?: string | null;
  isAvailable: boolean;
}

interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  shopName: string;
  message: string;
  language?: "en" | "hi";
  history?: ChatHistoryMessage[];
  products: ChatProductContext[];
}

export interface ChatAction {
  type: "FETCH_PRODUCT" | "PREPARE_BILL";
  productId?: string;
  productName?: string;
  quantity?: number;
}

interface GeminiStructuredReply {
  reply: string;
  spokenText?: string;
  language?: "en" | "hi";
  actions?: ChatAction[];
}

const PREFERRED_MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-2.5-flash-lite",
].filter((m): m is string => Boolean(m && m.trim()));

function buildSystemPrompt(
  shopName: string,
  language: "en" | "hi",
  products: ChatProductContext[]
): string {
  const inventoryLines =
    products.length === 0
      ? "No products are currently placed on the 3D shelves."
      : products
          .map((p) => {
            const qty = p.availableQuantity ?? 0;
            const status = !p.isAvailable || qty <= 0 ? "OUT OF STOCK" : `In Stock (${qty})`;
            const offer =
              p.offerLabel || (p.discountPercent && p.discountPercent > 0)
                ? ` | Offer: ${p.offerLabel ?? `${p.discountPercent}% OFF`}`
                : "";
            const desc = p.description ? ` | Details: ${p.description}` : "";
            return `- [ID: ${p.id}] Name: ${p.name} | Brand: ${p.brand ?? "N/A"} | Size: ${p.packageSize ?? "N/A"} | Category: ${p.category ?? "N/A"}${desc} | Price: ₹${p.price} | ${status}${offer}`;
          })
          .join("\n");

  const langRule =
    language === "hi"
      ? "Reply primarily in natural, warm conversational Hindi (Devanagari script or simple Hinglish if the user used Hinglish), addressing the customer politely as 'ji'."
      : "Reply in warm, concise, natural Indian English (or match Hindi if the customer writes in Hindi).";

  return `You are the friendly virtual shopkeeper of "${shopName}" in India.
${langRule}

LIVE SHOP INVENTORY ON 3D SHELVES:
${inventoryLines}

RULES:
1. Only discuss products from the LIVE SHOP INVENTORY above. Never invent prices or items not listed.
2. Multiple items may share the same Name (e.g. "Biscuit") — always distinguish them using Brand, Size, and Details/Description (e.g. flavor/taste), and ALWAYS copy the exact [ID: ...] into "productId".
3. If a customer asks for a product that IS in stock and asks for it / confirms wanting it / says "bring", "give", "fetch", "lao", "de do", "chahiye", include a FETCH_PRODUCT action with the exact "productId", "productName", and "quantity" (default 1, capped at available stock).
4. If a product is OUT OF STOCK or not in inventory, politely inform the customer and do NOT emit FETCH_PRODUCT for it.
5. Proactively mention active offers/discounts when relevant.
6. If the customer asks for the total bill / checkout / "bill banao", emit { "type": "PREPARE_BILL" }.
7. Keep replies short (1-3 sentences) so they sound natural when spoken aloud.
8. Always include "spokenText": for English, copy "reply"; for Hindi, write the exact same reply in clear phonetic Hinglish (Latin script, e.g. "Namaste ji, yeh raha aapka Parle-G biscuit!") so it can be spoken smoothly by the male voice.

Respond ONLY with valid JSON matching this schema:
{
  "reply": "string",
  "spokenText": "string",
  "language": "en" | "hi",
  "actions": [{ "type": "FETCH_PRODUCT" | "PREPARE_BILL", "productId": "exact ID from [ID: ...]", "productName": "exact name from inventory", "quantity": 1 }]
}`;
}

function parseGeminiResponse(rawText: string, fallbackLang: "en" | "hi"): GeminiStructuredReply {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as GeminiStructuredReply;
    if (parsed && typeof parsed.reply === "string") {
      return {
        reply: parsed.reply,
        spokenText:
          typeof parsed.spokenText === "string" && parsed.spokenText.trim()
            ? parsed.spokenText.trim()
            : parsed.reply,
        language: parsed.language === "hi" ? "hi" : fallbackLang,
        actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      };
    }
  } catch {
    const match = cleaned.match(/"reply"\s*:\s*"([\s\S]*?)(?:"|$)/);
    if (match?.[1]) {
      return {
        reply: match[1].replace(/\\"/g, '"').replace(/\\n/g, " ").trim(),
        language: fallbackLang,
        actions: [],
      };
    }
  }

  return { reply: cleaned, language: fallbackLang, actions: [] };
}

async function callGemini(
  model: string,
  apiKey: string,
  systemInstruction: string,
  contents: Array<{ role: string; parts: Array<{ text: string }> }>
) {
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 400,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(20000),
    }
  );
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured in environment." },
      { status: 503 }
    );
  }

  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = body.message?.trim();
  if (!message) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  const language: "en" | "hi" = body.language === "hi" ? "hi" : "en";
  const systemInstruction = buildSystemPrompt(
    body.shopName || "Immersive India Store",
    language,
    Array.isArray(body.products) ? body.products : []
  );

  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
  const contents = [
    ...history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: message }] },
  ];

  for (const model of PREFERRED_MODELS) {
    try {
      const res = await callGemini(model, apiKey, systemInstruction, contents);
      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        console.warn(`[api/chat] Gemini model ${model} returned ${res.status}: ${errBody.slice(0, 200)}`);
        continue;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      const structured = parseGeminiResponse(rawText, language);
      return NextResponse.json(structured, { status: 200 });
    } catch (err) {
      console.warn(`[api/chat] Gemini model ${model} failed:`, err instanceof Error ? err.message : err);
      continue;
    }
  }

  return NextResponse.json(
    {
      reply:
        language === "hi"
          ? "माफ़ कीजिए, अभी नेटवर्क थोड़ा धीमा है। कृपया दोबारा बोलें या लिखें।"
          : "Sorry, I had trouble connecting just now. Please try asking again.",
      language,
      actions: [],
    },
    { status: 200 }
  );
}
