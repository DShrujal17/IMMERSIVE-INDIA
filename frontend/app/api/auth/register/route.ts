import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, loginUser, registerUser } from "@/lib/api/auth";
import type { RegisterRequest } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: RegisterRequest;
  try {
    body = (await request.json()) as RegisterRequest;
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

  const registerResult = await registerUser(body);

  if (!registerResult.ok) {
    return NextResponse.json(
      { error: registerResult.error },
      { status: registerResult.error.status ?? 503 }
    );
  }

  const loginResult = await loginUser({
    email: body.email,
    password: body.password,
  });

  if (!loginResult.ok) {
    return NextResponse.json(
      { ...registerResult.data, authenticated: false },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const expiresDate = new Date(loginResult.data.expiresAt);
  const response = NextResponse.json(
    { ...registerResult.data, authenticated: true },
    {
      status: 201,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );

  response.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: loginResult.data.accessToken,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    expires: Number.isNaN(expiresDate.getTime()) ? undefined : expiresDate,
  });

  return response;
}
