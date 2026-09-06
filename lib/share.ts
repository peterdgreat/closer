export function inviteUrl(token: string, appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""): string {
  const base = appUrl.replace(/\/$/, "") || (typeof window !== "undefined" ? window.location.origin : "");
  return `${base}/invite/${token}`;
}

export function inviteShareText(childName: string | null, url: string): string {
  const who = childName?.trim() ? childName.trim() : "the family";
  return `You're invited to a private family space for ${who} on Closer. Only people with this link can join:\n${url}`;
}

export function whatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
