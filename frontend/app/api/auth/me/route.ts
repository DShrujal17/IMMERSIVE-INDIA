import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, getCurrentUser } from "@/lib/api/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json({ user: null }, { status: 200 });
  }

  const result = await getCurrentUser(token);

  if (!result.ok) {
    const response = NextResponse.json(
      { user: null, error: result.error },
      { status: result.error.status === 401 ? 200 : (result.error.status ?? 503) }
    );
    if (result.error.status === 401 || result.error.status === 403) {
      response.cookies.delete(AUTH_COOKIE_NAME);
    }
    return response;
  }

  return NextResponse.json(
    { user: result.data },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
