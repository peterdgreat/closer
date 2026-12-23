// Accept application paths only. Never forward an arbitrary query or fragment to a provider.
export function authDestination(path: string | null) {
  return path && /^\/(?:invite\/[A-Za-z0-9_-]+|home|family|profile|onboarding|moments(?:\/[A-Za-z0-9_-]+)*)$/.test(path)
    ? path
    : "/home";
}

export function callbackUrl() {
  const next = authDestination(new URLSearchParams(window.location.search).get("next"));
  return window.location.origin + "/auth/callback?" + new URLSearchParams({ next });
}
