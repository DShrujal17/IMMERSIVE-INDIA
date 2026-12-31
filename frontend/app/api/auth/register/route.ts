import { NextResponse } from "next/server";
import { registerUser } from "@/lib/api/auth";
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

  const result = await registerUser(body);

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.error.status ?? 503 }
    );
  }

  return NextResponse.json(result.data, {
    status: 201,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
