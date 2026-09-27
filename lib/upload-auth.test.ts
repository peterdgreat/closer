import { describe, expect, it } from "vitest";
import { createUploadAuthorization, verifyUploadAuthorization } from "./upload-auth";

describe("bulk upload authorization", () => {
  const payload = {
    importId: "70e14dda-84f9-4ab0-b04e-f4da56c13975",
    familyId: "d5850276-07ee-4a11-a482-44b6f79b4770",
    objectKey: "families/d5850276-07ee-4a11-a482-44b6f79b4770/moments/image.jpg",
    mimeType: "image/jpeg",
    size: 128,
    contentHash: "a".repeat(64),
    hashAlgorithm: "sha256" as const,
  };

  it("authenticates an unchanged import upload", () => {
    const token = createUploadAuthorization(payload, "server-secret");
    expect(verifyUploadAuthorization(payload, token, "server-secret")).toBe(true);
  });

  it("rejects a changed key, family, size, or signing secret", () => {
    const token = createUploadAuthorization(payload, "server-secret");
    expect(verifyUploadAuthorization({ ...payload, objectKey: "families/other/moments/a.jpg" }, token, "server-secret")).toBe(false);
    expect(verifyUploadAuthorization({ ...payload, size: 129 }, token, "server-secret")).toBe(false);
    expect(verifyUploadAuthorization({ ...payload, contentHash: "b".repeat(64) }, token, "server-secret")).toBe(false);
    expect(verifyUploadAuthorization(payload, token, "different-secret")).toBe(false);
  });
});