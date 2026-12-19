import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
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

// Keep credentials request-scoped and defer setup until a key passes authorization.
export function createViewSigner() {
  let client: S3Client | undefined;
  return (objectKey: string) => signViewUrl(client ??= r2Client(), objectKey);
}

async function signViewUrl(client: S3Client, objectKey: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: bucket(),
    Key: objectKey,
    ChecksumMode: undefined,
  });
  const url = await getSignedUrl(client, command, {
    expiresIn: SIGNED_VIEW_TTL_SECONDS,
    unhoistableHeaders: new Set(["x-amz-checksum-mode"]),
  });
  return stripChecksumParams(url);
}

export async function headObject(objectKey: string): Promise<{ size: number; contentType: string | null }> {
  const result = await r2Client().send(new HeadObjectCommand({ Bucket: bucket(), Key: objectKey }));
  return { size: Number(result.ContentLength ?? 0), contentType: result.ContentType ?? null };
}

export async function ensureImageVariant(
  originalKey: string,
  variantKey: string,
  variant: "thumbnail" | "display",
): Promise<boolean> {
  try {
    await headObject(variantKey);
    return true;
  } catch {
    // Generate the derivative only when the requested private object is missing.
  }

  const original = await r2Client().send(new GetObjectCommand({ Bucket: bucket(), Key: originalKey }));
  if (!original.Body || !original.ContentType?.startsWith("image/")) return false;

  const input = await original.Body.transformToByteArray();
  const image = sharp(input, { failOn: "none" });
  const resized = image.resize({
    width: variant === "thumbnail" ? 480 : 1600,
    height: variant === "thumbnail" ? 480 : 1600,
    fit: "inside",
    withoutEnlargement: true,
  });
  const output = original.ContentType === "image/png"
    ? await resized.png().toBuffer()
    : original.ContentType === "image/webp"
      ? await resized.webp({ quality: variant === "thumbnail" ? 72 : 84 }).toBuffer()
      : await resized.jpeg({ quality: variant === "thumbnail" ? 72 : 84, mozjpeg: true }).toBuffer();

  await r2Client().send(new PutObjectCommand({
    Bucket: bucket(),
    Key: variantKey,
    Body: output,
    ContentType: original.ContentType,
  }));
  return true;
}

export async function createMultipartUpload(objectKey: string, mimeType: string): Promise<string> {
  const result = await r2Client().send(new CreateMultipartUploadCommand({
    Bucket: bucket(),
    Key: objectKey,
    ContentType: mimeType,
  }));
  if (!result.UploadId) throw new Error("Could not start this large upload");
  return result.UploadId;
}

export async function signMultipartPartUrl(params: {
  objectKey: string;
  uploadId: string;
  partNumber: number;
}): Promise<string> {
  const command = new UploadPartCommand({
    Bucket: bucket(),
    Key: params.objectKey,
    UploadId: params.uploadId,
    PartNumber: params.partNumber,
  });
  return getSignedUrl(r2Client(), command, { expiresIn: SIGNED_UPLOAD_TTL_SECONDS });
}

export async function listMultipartParts(params: { objectKey: string; uploadId: string }) {
  const result = await r2Client().send(new ListPartsCommand({
    Bucket: bucket(),
    Key: params.objectKey,
    UploadId: params.uploadId,
  }));
  return (result.Parts ?? []).flatMap((part) => part.PartNumber && part.ETag
    ? [{ partNumber: part.PartNumber, etag: part.ETag, size: Number(part.Size ?? 0) }]
    : []);
}

export async function completeMultipartUpload(params: {
  objectKey: string;
  uploadId: string;
  parts: { partNumber: number; etag: string }[];
}): Promise<void> {
  await r2Client().send(new CompleteMultipartUploadCommand({
    Bucket: bucket(),
    Key: params.objectKey,
    UploadId: params.uploadId,
    MultipartUpload: {
      Parts: params.parts
        .sort((left, right) => left.partNumber - right.partNumber)
        .map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
    },
  }));
}

export async function abortMultipartUpload(params: { objectKey: string; uploadId: string }): Promise<void> {
  await r2Client().send(new AbortMultipartUploadCommand({
    Bucket: bucket(),
    Key: params.objectKey,
    UploadId: params.uploadId,
  }));
}
