import { UploadKind } from "@/lib/media";
import { fetchApi } from "@/lib/api-client";

type SignResponse = {
  uploads: {
    objectKey: string;
    uploadUrl: string;
    mimeType: string;
    size: number;
    kind: UploadKind;
  }[];
  error?: string;
};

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
