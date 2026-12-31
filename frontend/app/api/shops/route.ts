import { NextResponse } from "next/server";
import { getPublicShops } from "@/lib/api/shops";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getPublicShops();

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.error.status ?? 503 }
    );
  }

  return NextResponse.json(result.data, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
