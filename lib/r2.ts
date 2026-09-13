import { PutObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireEnv } from "@/lib/env";
import {
  SIGNED_UPLOAD_TTL_SECONDS,
  SIGNED_VIEW_TTL_SECONDS,
  UploadKind,
  extensionForMime,
} from "@/lib/media";

function r2Client(): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: requireEnv("R2_ENDPOINT"),
    credentials: {
      accessKeyId: requireEnv("R2_ACCESS_KEY_ID"),
      secretAccessKey: requireEnv("R2_SECRET_ACCESS_KEY"),
    },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export { r2Client };

function bucket(): string {
  return requireEnv("R2_BUCKET_NAME");
}

export { bucket };

export function buildObjectKey(params: {
  familyId?: string;
  userId?: string;
  kind: UploadKind;
  mimeType: string;
}): string {
  const ext = extensionForMime(params.mimeType);
  if (!ext) {
    throw new Error("Unsupported file type");
  }
  const id = crypto.randomUUID();
  switch (params.kind) {
    case "moment_image":
      if (!params.familyId) throw new Error("familyId required for moment_image uploads");
      return `families/${params.familyId}/moments/${id}.${ext}`;
    case "moment_video":
      if (!params.familyId) throw new Error("familyId required for moment_video uploads");
      return `families/${params.familyId}/videos/${id}.${ext}`;
    case "child_avatar":
      if (!params.familyId) throw new Error("familyId required for child_avatar uploads");
      return `families/${params.familyId}/children/${id}.${ext}`;
    case "user_avatar":
      if (!params.userId) throw new Error("userId required for user_avatar uploads");
      return `users/${params.userId}/avatars/${id}.${ext}`;
  }
}

function stripChecksumParams(url: string): string {
  const parsed = new URL(url);
  const toDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (lower.startsWith("x-amz-checksum-") || lower.startsWith("x-amz-sdk-checksum-")) {
      toDelete.push(key);
    }
  }
  for (const key of toDelete) {
    parsed.searchParams.delete(key);
  }
  return parsed.toString();
}

export async function signUploadUrl(objectKey: string, mimeType: string): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: bucket(),
    Key: objectKey,
    ContentType: mimeType,
    ChecksumAlgorithm: undefined,
  });
  const url = await getSignedUrl(r2Client(), command, {
    expiresIn: SIGNED_UPLOAD_TTL_SECONDS,
    unhoistableHeaders: new Set(["x-amz-checksum-crc32", "x-amz-sdk-checksum-algorithm"]),
  });
  return stripChecksumParams(url);
}

export async function signViewUrl(objectKey: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: bucket(),
    Key: objectKey,
    ChecksumMode: undefined,
  });
  const url = await getSignedUrl(r2Client(), command, {
    expiresIn: SIGNED_VIEW_TTL_SECONDS,
    unhoistableHeaders: new Set(["x-amz-checksum-mode"]),
  });
  return stripChecksumParams(url);
}
