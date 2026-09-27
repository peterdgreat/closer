import { UploadKind } from "@/lib/media";
import { fetchApi } from "@/lib/api-client";

export type ExistingExactDuplicate = { occurredAt: string; momentId: string };

export async function checkExactDuplicates(params: {
  familyId: string;
  childId: string;
  hashes: string[];
}): Promise<Record<string, ExistingExactDuplicate>> {
  const uniqueHashes = [...new Set(params.hashes)];
  const matches: Record<string, ExistingExactDuplicate> = {};
  for (let index = 0; index < uniqueHashes.length; index += 200) {
    const payload = await fetchApi<{ matches: Record<string, ExistingExactDuplicate> }>(
      "/api/moments/import/duplicates",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: params.familyId,
          childId: params.childId,
          hashes: uniqueHashes.slice(index, index + 200),
        }),
      },
      "Could not check previous memories",
    );
    Object.assign(matches, payload.matches);
  }
  return matches;
}

type SignResponse = {
  uploads: {
    objectKey: string;
    uploadUrl: string;
    mimeType: string;
    size: number;
    kind: UploadKind;
    authorization?: string;
    contentHash?: string;
    hashAlgorithm?: "sha256";
  }[];
  error?: string;
};

export type SignedMomentUpload = Omit<SignResponse["uploads"][number], "uploadUrl">;

export async function signAndUploadMomentFile(params: {
  importId: string;
  familyId: string;
  childId: string;
  file: File;
  contentHash: string;
  kind: "moment_image" | "moment_video";
  onProgress?: (percent: number) => void;
  onSigned?: (upload: SignedMomentUpload) => void | Promise<void>;
}): Promise<SignedMomentUpload> {
  const payload = await fetchApi<{
    upload?: SignedMomentUpload & { uploadUrl: string };
    error?: string;
  }>("/api/moments/import/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      importId: params.importId,
      familyId: params.familyId,
      childId: params.childId,
      kind: params.kind,
      mimeType: params.file.type,
      size: params.file.size,
      contentHash: params.contentHash,
      hashAlgorithm: "sha256",
    }),
  }, "Could not prepare this memory");
  const signed = payload.upload;
  if (!signed) throw new Error(payload.error || "Could not prepare this memory");
  await params.onSigned?.({
    objectKey: signed.objectKey,
    mimeType: signed.mimeType,
    size: signed.size,
    kind: signed.kind,
    authorization: signed.authorization,
    contentHash: params.contentHash,
    hashAlgorithm: "sha256",
  });

  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", signed.uploadUrl);
    request.setRequestHeader("Content-Type", params.file.type);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        params.onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error("Couldn't upload this memory."));
    };
    request.onerror = () => reject(new Error("Network error. Check your connection and try again."));
    request.onabort = () => reject(new Error("Upload paused. Try again when you're ready."));
    request.send(params.file);
  });

  return {
    objectKey: signed.objectKey,
    mimeType: signed.mimeType,
    size: signed.size,
    kind: signed.kind,
    authorization: signed.authorization,
    contentHash: params.contentHash,
    hashAlgorithm: "sha256",
  };
}

export async function uploadFilesToR2(params: {
  familyId: string;
  files: { file: File; kind: UploadKind }[];
}): Promise<{ objectKey: string; mimeType: string; size: number; kind: UploadKind }[]> {
  const payload = await fetchApi<SignResponse>("/api/uploads/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      familyId: params.familyId,
      files: params.files.map(({ file, kind }) => ({
        kind,
        mimeType: file.type,
        size: file.size,
      })),
    }),
  }, "Could not start upload");
  if (!payload.uploads) throw new Error(payload.error || "Could not start upload");

  await Promise.all(
    payload.uploads.map(async (signed, index) => {
      const file = params.files[index].file;
      const put = await fetch(signed.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed for ${file.name}. Please try again.`);
    }),
  );

  return payload.uploads.map((signed) => ({
    objectKey: signed.objectKey,
    mimeType: signed.mimeType,
    size: signed.size,
    kind: signed.kind,
  }));
}

export async function uploadSingleFileToR2(params: {
  uploadUrl: string;
  file: File;
}): Promise<void> {
  const put = await fetch(params.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": params.file.type },
    body: params.file,
  });
  if (!put.ok) {
    throw new Error("Upload failed. Please try again.");
  }
}

export async function fetchViewUrls(
  familyIdOrOptions:
    | string
    | { familyId?: string; userId?: string },
  objectKeys: string[],
): Promise<Record<string, string>> {
  const unique = [...new Set(objectKeys)];
  if (unique.length === 0) return {};

  const options =
    typeof familyIdOrOptions === "string"
      ? { familyId: familyIdOrOptions }
      : familyIdOrOptions;

  const urls: Record<string, string> = {};
  for (let index = 0; index < unique.length; index += 40) {
    const chunk = unique.slice(index, index + 40);
    const payload = await fetchApi<{ urls?: Record<string, string> }>("/api/media/view-urls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        familyId: options.familyId,
        objectKeys: chunk,
      }),
    }, "Could not load photos");
    if (!payload.urls) throw new Error("Could not load photos");
    Object.assign(urls, payload.urls);
  }
  return urls;
}
