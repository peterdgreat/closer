import { sha256 } from "@noble/hashes/sha2.js";

export const CONTENT_HASH_ALGORITHM = "sha256" as const;
const HASH_CHUNK_BYTES = 1024 * 1024;
const YIELD_EVERY_CHUNKS = 4;

export async function hashFileSha256(
  file: File,
  onProgress?: (bytesHashed: number, totalBytes: number) => void,
): Promise<string> {
  const hasher = sha256.create();
  let bytesHashed = 0;
  let chunksHashed = 0;

  while (bytesHashed < file.size) {
    const end = Math.min(bytesHashed + HASH_CHUNK_BYTES, file.size);
    const chunk = new Uint8Array(await file.slice(bytesHashed, end).arrayBuffer());
    hasher.update(chunk);
    bytesHashed = end;
    chunksHashed += 1;
    onProgress?.(bytesHashed, file.size);

    if (chunksHashed % YIELD_EVERY_CHUNKS === 0) {
      await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
    }
  }

  return Array.from(hasher.digest(), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
