import { SIGNED_VIEW_TTL_SECONDS } from "./media";

// A media element cannot tell us whether storage rejected an expired URL.
// Allow one fresh authorization for an aging link per user-initiated attempt.
export function shouldRenewView(requestedAt: number, alreadyRetried: boolean, now: number) {
  return !alreadyRetried && now - requestedAt >= (SIGNED_VIEW_TTL_SECONDS - 15) * 1000;
}

export function interactionError(action: string, code?: string) {
  if (code === "42501" || code === "PGRST116") {
    return "This action is unavailable. Reload to check your family access.";
  }
  return `Could not ${action}. Check your connection and try again.`;
}
