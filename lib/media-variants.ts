export type MediaVariant = "original" | "thumbnail" | "display";

export function mediaVariantName(variant: MediaVariant): string {
  return variant === "original" ? "original" : variant === "thumbnail" ? "thumbnail" : "display";
}

export function stripVariantSuffix(objectKey: string): string {
  const sanitized = objectKey.split("?")[0];
  const lastSlash = sanitized.lastIndexOf("/");
  const basename = sanitized.slice(lastSlash + 1);
  const variantMatch = basename.match(/^(.*)-(thumbnail|display|poster)(\.[A-Za-z0-9]+)?$/);
  if (!variantMatch) return sanitized;
  const stem = variantMatch[1];
  const extension = variantMatch[3] ?? "";
  return `${sanitized.slice(0, lastSlash + 1)}${stem}${extension}`;
}

export function mediaVariantKey(originalKey: string, variant: MediaVariant): string {
  if (variant === "original") return originalKey;
  const sanitized = originalKey.split("?")[0];
  const lastSlash = sanitized.lastIndexOf("/");
  const lastDot = sanitized.lastIndexOf(".");
  const base = sanitized.slice(0, lastDot > lastSlash ? lastDot : sanitized.length);
  const extension = lastDot > lastSlash ? sanitized.slice(lastDot) : "";
  return `${base}-${mediaVariantName(variant)}${extension}`;
}

export function mediaPosterKey(originalKey: string): string {
  const sanitized = originalKey.split("?")[0];
  const lastSlash = sanitized.lastIndexOf("/");
  const lastDot = sanitized.lastIndexOf(".");
  const base = sanitized.slice(0, lastDot > lastSlash ? lastDot : sanitized.length);
  return `${base}-poster.jpg`;
}

export function isVideoObjectKey(objectKey: string): boolean {
  return objectKey.split("?")[0].includes("/videos/");
}

export function mediaVariantFromPurpose(purpose: "thumbnail" | "display" | "original"): MediaVariant {
  if (purpose === "thumbnail") return "thumbnail";
  if (purpose === "display") return "display";
  return "original";
}

export function isVariantObjectKey(objectKey: string): boolean {
  const sanitized = objectKey.split("?")[0];
  return /(?:^|\/)[^/]+-(thumbnail|display|poster)(\.[A-Za-z0-9]+)?$/.test(sanitized);
}
