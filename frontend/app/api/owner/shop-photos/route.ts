import { NextResponse } from "next/server";
import { getBackendBaseUrl } from "@/lib/api/client";
import { getAccessToken, unauthorizedResponse } from "@/lib/api/proxy";
import type { ProblemDetails } from "@/lib/api/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const token = await getAccessToken();
  if (!token) {
    return unauthorizedResponse();
  }

  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      {
        error: {
          code: "BACKEND_UNCONFIGURED",
          message: "Backend API URL is not configured.",
          status: 503,
        },
      },
      { status: 503 }
    );
  }

  let incomingForm: FormData;
  try {
    incomingForm = await request.formData();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid multipart form data.",
          status: 400,
        },
      },
      { status: 400 }
    );
  }

  const outgoingForm = new FormData();
  const files = incomingForm.getAll("Files");
  const fallbackFiles = files.length > 0 ? files : incomingForm.getAll("files");
  for (const item of fallbackFiles) {
    if (item instanceof File) {
      outgoingForm.append("Files", item, item.name);
    }
  }

  try {
    const response = await fetch(`${baseUrl}/api/v1/owner/shop-photos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: outgoingForm,
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      let problem: ProblemDetails | null = null;
      try {
        problem = (await response.json()) as ProblemDetails;
      } catch {
        problem = null;
      }

      return NextResponse.json(
        {
          error: {
            code:
              response.status === 413
                ? "PAYLOAD_TOO_LARGE"
                : response.status === 401
                  ? "UNAUTHORIZED"
                  : response.status === 403
                    ? "FORBIDDEN"
                    : "VALIDATION_ERROR",
            message:
              problem?.detail ??
              problem?.title ??
              (response.status === 413
                ? "Uploaded photos exceed the 5 MiB per-file limit."
                : "Unable to upload shop photos."),
            status: response.status,
            fieldErrors: problem?.errors,
          },
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "BACKEND_UNAVAILABLE",
          message: "Unable to reach the backend photo upload endpoint.",
          status: 503,
        },
      },
      { status: 503 }
    );
  }
}
