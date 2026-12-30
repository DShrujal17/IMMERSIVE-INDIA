import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, loginUser } from "@/lib/api/auth";
import type { LoginRequest } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: LoginRequest;
  try {
    body = (await request.json()) as LoginRequest;
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid JSON request body.",
          status: 400,
        },
      },
      { status: 400 }
    );
  }

  const result = await loginUser(body);

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.error.status ?? 503 }
    );
  }

  const expiresDate = new Date(result.data.expiresAt);
  const response = NextResponse.json(
    {
      user: result.data.user,
      expiresAt: result.data.expiresAt,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );

  response.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: result.data.accessToken,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    expires: Number.isNaN(expiresDate.getTime()) ? undefined : expiresDate,
  });

  return response;
}
