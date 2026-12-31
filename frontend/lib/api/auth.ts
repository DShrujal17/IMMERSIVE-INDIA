import { fetchFromBackend } from "./client";
import type {
  ApiResult,
  AuthUser,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
} from "./types";

export const AUTH_COOKIE_NAME = "ii_access_token";

export async function registerUser(
  payload: RegisterRequest
): Promise<ApiResult<AuthUser>> {
  return fetchFromBackend<AuthUser>("/api/v1/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function loginUser(
  payload: LoginRequest
): Promise<ApiResult<LoginResponse>> {
  return fetchFromBackend<LoginResponse>("/api/v1/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function getCurrentUser(
  accessToken: string
): Promise<ApiResult<AuthUser>> {
  return fetchFromBackend<AuthUser>("/api/v1/auth/me", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}
