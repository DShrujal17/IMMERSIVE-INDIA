import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME } from "@/lib/api/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const response = NextResponse.json(
    { ok: true },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
  response.cookies.delete(AUTH_COOKIE_NAME);
  return response;
}
