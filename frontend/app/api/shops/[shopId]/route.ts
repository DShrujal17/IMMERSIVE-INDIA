import { NextResponse } from "next/server";
import { getPublicShopById } from "@/lib/api/shops";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ shopId: string }> }
) {
  const { shopId } = await context.params;
  const result = await getPublicShopById(shopId);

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
