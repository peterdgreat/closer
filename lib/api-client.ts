import type { ApiErrorPayload } from "./http";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function isAccessDenied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

export async function readApiResponse<T>(response: Response, fallback: string): Promise<T> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(response.ok ? fallback : `Request failed (${response.status})`, response.status);
  }

  if (!response.ok) {
    const message = (payload as ApiErrorPayload | null)?.error;
    throw new ApiError(message || `${fallback} (${response.status})`, response.status);
  }
  return payload as T;
}

export async function fetchApi<T>(
  input: RequestInfo | URL,
  init: RequestInit,
  fallback: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, { ...init, credentials: init.credentials ?? "include" });
  } catch {
    throw new Error("Network error. Check your connection and try again.");
  }
  return readApiResponse<T>(response, fallback);
}
