import type { ApiErrorPayload } from "./http";

export async function readApiResponse<T>(response: Response, fallback: string): Promise<T> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(response.ok ? fallback : `Request failed (${response.status})`);
  }

  if (!response.ok) {
    const message = (payload as ApiErrorPayload | null)?.error;
    throw new Error(message || `${fallback} (${response.status})`);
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
