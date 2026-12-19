import { z } from "zod";

export type ApiErrorPayload = {
  error: string;
  issues?: unknown;
  requestId?: string;
};

export function requestId(): string {
  return crypto.randomUUID();
}

export function apiError(
  message: string,
  status = 400,
  options?: { issues?: unknown; requestId?: string },
): Response {
  return Response.json(
    {
      error: message,
      ...(options?.issues === undefined ? {} : { issues: options.issues }),
      ...(options?.requestId ? { requestId: options.requestId } : {}),
    } satisfies ApiErrorPayload,
    { status },
  );
}

export async function parseJson<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
): Promise<{ data: z.infer<T> } | { response: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { response: apiError("Request body must be valid JSON", 400) };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      response: apiError("Invalid request", 400, { issues: z.flattenError(parsed.error) }),
    };
  }
  return { data: parsed.data };
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
