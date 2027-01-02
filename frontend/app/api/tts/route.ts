import dns from "node:dns";
import { NextRequest, NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

dns.setDefaultResultOrder("ipv4first");

export const dynamic = "force-dynamic";

// Single consistent Indian male neural voice for both Hindi and English
const SHOPKEEPER_VOICE = "hi-IN-MadhurNeural";

let sharedTts: MsEdgeTTS | null = null;
let initPromise: Promise<MsEdgeTTS> | null = null;

async function getWarmTts(): Promise<MsEdgeTTS> {
  if (sharedTts) return sharedTts;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const client = new MsEdgeTTS({
      connectionTimeoutMs: 4000,
      synthesisTimeoutMs: 6000,
    });
    await client.setMetadata(
      SHOPKEEPER_VOICE,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
    );
    sharedTts = client;
    return client;
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

function resetWarmTts() {
  try {
    sharedTts?.close();
  } catch {
    // Ignore close errors
  }
  sharedTts = null;
  initPromise = null;
}

function sanitizeForSsml(raw: string): string {
  return raw
    .replace(/₹\s*/g, "rupees ")
    .replace(/&/g, " and ")
    .replace(/[<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 800);
}

async function synthesizeOnce(text: string): Promise<Buffer> {
  const tts = await getWarmTts();
  const { audioStream } = tts.toStream(text);
  const chunks: Buffer[] = [];

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("TTS stream timeout"));
    }, 5000);

    audioStream.on("data", (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    audioStream.on("end", () => {
      clearTimeout(timer);
      resolve();
    });
    audioStream.on("error", (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  if (chunks.length === 0) {
    throw new Error("Empty TTS audio");
  }

  return Buffer.concat(chunks);
}

export async function POST(req: NextRequest) {
  let body: { text?: string };
  try {
    body = (await req.json()) as { text?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const text = sanitizeForSsml(body.text ?? "");
  if (!text) {
    return NextResponse.json({ error: "Text is required." }, { status: 400 });
  }

  try {
    const audioBuffer = await synthesizeOnce(text);
    return new NextResponse(new Uint8Array(audioBuffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    // Reconnect once if the cached WebSocket closed
    resetWarmTts();
    try {
      const audioBuffer = await synthesizeOnce(text);
      return new NextResponse(new Uint8Array(audioBuffer), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "no-store",
        },
      });
    } catch {
      resetWarmTts();
      return NextResponse.json(
        { error: "Unable to synthesize shopkeeper voice." },
        { status: 503 }
      );
    }
  }
}
