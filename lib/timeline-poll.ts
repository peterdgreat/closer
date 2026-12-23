export type TimelinePoll = { state: "unavailable" } | { state: "retry" } | { state: "current"; count: number };

export async function pollTimeline(params: URLSearchParams): Promise<TimelinePoll> {
  try {
    const response = await fetch(`/api/moments/updates?${params}`, {
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if ([401, 403, 404].includes(response.status)) return { state: "unavailable" };
    if (!response.ok) return { state: "retry" };
    const { count } = await response.json();
    if (!Number.isSafeInteger(count) || count < 0) return { state: "retry" };
    return { state: "current", count };
  } catch {
    return { state: "retry" };
  }
}
