import { createHmac, timingSafeEqual } from "node:crypto";

export type UploadAuthorizationPayload = {
  importId: string;
  familyId: string;
  objectKey: string;
  mimeType: string;
  size: number;
  contentHash: string;
  hashAlgorithm: "sha256";
};

function serialized(payload: UploadAuthorizationPayload): string {
  return JSON.stringify([
    payload.importId,
    payload.familyId,
    payload.objectKey,
    payload.mimeType,
    payload.size,
    payload.contentHash,
    payload.hashAlgorithm,
  ]);
}

export function createUploadAuthorization(
  payload: UploadAuthorizationPayload,
  secret: string,
): string {
  return createHmac("sha256", secret).update(serialized(payload)).digest("base64url");
}

export function verifyUploadAuthorization(
  payload: UploadAuthorizationPayload,
  token: string,
  secret: string,
): boolean {
  const expected = Buffer.from(createUploadAuthorization(payload, secret));
  const supplied = Buffer.from(token);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}