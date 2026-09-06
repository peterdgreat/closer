export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VIDEO_MIME_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_MOMENT = 8;
export const MAX_VIDEOS_PER_MOMENT = 1;
export const SIGNED_UPLOAD_TTL_SECONDS = 10 * 60;
export const SIGNED_VIEW_TTL_SECONDS = 10 * 60;

export type UploadKind = "moment_image" | "moment_video" | "child_avatar" | "user_avatar";

export function extensionForMime(mime: string): string | null {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
    case "video/quicktime":
      return "mov";
    default:
      return null;
  }
}

export function validateUpload(kind: UploadKind, mimeType: string, size: number): string | null {
  if (kind === "moment_image" || kind === "child_avatar" || kind === "user_avatar") {
    if (!IMAGE_MIME_TYPES.includes(mimeType as (typeof IMAGE_MIME_TYPES)[number])) {
      return "Photos must be JPEG, PNG, or WebP.";
    }
    const limit =
      kind === "moment_image" ? MAX_IMAGE_BYTES : MAX_AVATAR_BYTES;
    if (size <= 0 || size > limit) {
      return kind === "moment_image"
        ? "Photos must be 15 MB or smaller."
        : "Profile photos must be 5 MB or smaller.";
    }
    return null;
  }

  if (!VIDEO_MIME_TYPES.includes(mimeType as (typeof VIDEO_MIME_TYPES)[number])) {
    return "Videos must be MP4, WebM, or MOV.";
  }
  if (size <= 0 || size > MAX_VIDEO_BYTES) {
    return "Videos must be 80 MB or smaller.";
  }
  return null;
}

export function mediaKindFromUpload(kind: UploadKind): "image" | "video" {
  return kind === "moment_video" ? "video" : "image";
}
