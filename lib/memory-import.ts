import { parse } from "exifr";
import {
  IMAGE_MIME_TYPES,
  MAX_IMAGES_PER_MOMENT,
  VIDEO_MIME_TYPES,
  validateUpload,
} from "./media";
import { hashFileSha256 } from "./content-hash";

export type CaptureSource = "exif" | "file" | "today";

export type ImportItem = {
  id: string;
  file: File;
  occurredAt: Date;
  captureSource: CaptureSource;
  contentHash: string;
  duplicateKind?: "batch" | "archive";
  duplicateMomentId?: string;
  include: boolean;
  archiveChecked: boolean;
  existingDate?: string;
  preparationError?: string;
};

export type ImportGroup = {
  id: string;
  occurredAt: Date;
  items: ImportItem[];
};

export type ImportAnalysis = {
  items: ImportItem[];
  unsupported: { file: File; reason: string }[];
  preparationErrors: { file: File; reason: string }[];
};

export type ExistingFingerprintMatch = { occurredAt: string; momentId: string };

export function markArchiveDuplicates(
  items: ImportItem[],
  matches: Record<string, ExistingFingerprintMatch>,
): ImportItem[] {
  return items.map((item) => {
    const match = matches[item.contentHash];
    return match
      ? {
        ...item,
        duplicateKind: "archive",
        duplicateMomentId: match.momentId,
        existingDate: match.occurredAt,
        include: false,
        archiveChecked: true,
      }
        : { ...item, archiveChecked: true };
  });
}

const GROUP_GAP_MS = 90 * 60 * 1000;
const HASH_CONCURRENCY = 2;

export function parseExifDate(value: unknown, offset?: unknown): Date | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value !== "string") return null;

  const match = value.match(/^(\d{4})[:/-](\d{2})[:/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!match) return null;

  const [, year, month, day, hour, minute, second] = match;
  const offsetText = typeof offset === "string" ? offset : "";
  if (/^[+-]\d{2}:?\d{2}$/.test(offsetText)) {
    const normalizedOffset = offsetText.includes(":")
      ? offsetText
      : `${offsetText.slice(0, 3)}:${offsetText.slice(3)}`;
    const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${normalizedOffset}`);
    return Number.isFinite(date.getTime()) ? date : null;
  }

  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  return Number.isFinite(date.getTime()) ? date : null;
}

async function captureDate(file: File, fallbackNow: Date): Promise<{ date: Date; source: CaptureSource }> {
  if (IMAGE_MIME_TYPES.includes(file.type as (typeof IMAGE_MIME_TYPES)[number])) {
    try {
      const tags = await parse(file, {
        pick: ["DateTimeOriginal", "CreateDate", "MediaCreateDate", "OffsetTimeOriginal"],
        reviveValues: false,
      });
      const value = tags?.DateTimeOriginal ?? tags?.CreateDate ?? tags?.MediaCreateDate;
      const parsed = parseExifDate(value, tags?.OffsetTimeOriginal);
      if (parsed) return { date: parsed, source: "exif" };
    } catch {
      // Missing or malformed metadata falls through to the file date.
    }
  }

  if (Number.isFinite(file.lastModified) && file.lastModified > 0) {
    return { date: new Date(file.lastModified), source: "file" };
  }
  return { date: new Date(fallbackNow), source: "today" };
}

export async function analyzeSelectedFiles(
  files: File[],
  fallbackNow = new Date(),
  onHashProgress?: (completed: number, total: number) => void,
): Promise<ImportAnalysis> {
  const supported: File[] = [];
  const unsupported: ImportAnalysis["unsupported"] = [];
  const preparationErrors: ImportAnalysis["preparationErrors"] = [];

  for (const file of files) {
    const kind = IMAGE_MIME_TYPES.includes(file.type as (typeof IMAGE_MIME_TYPES)[number])
      ? "moment_image"
      : VIDEO_MIME_TYPES.includes(file.type as (typeof VIDEO_MIME_TYPES)[number])
        ? "moment_video"
        : null;
    if (!kind) {
      unsupported.push({ file, reason: validateUpload("moment_image", file.type, file.size) ?? "Unsupported file type." });
      continue;
    }
    const problem = validateUpload(kind, file.type, file.size);
    if (problem) unsupported.push({ file, reason: problem });
    else supported.push(file);
  }

  const items: ImportItem[] = [];
  for (let index = 0; index < supported.length; index += 4) {
    const chunk = await Promise.all(supported.slice(index, index + 4).map(async (file) => {
      const captured = await captureDate(file, fallbackNow);
      return {
        id: `import-${globalThis.crypto.randomUUID()}`,
        file,
        occurredAt: captured.date,
        captureSource: captured.source,
        contentHash: "",
        include: true,
        archiveChecked: false,
      } satisfies ImportItem;
    }));
    items.push(...chunk);
  }

  const firstByHash = new Set<string>();
  const preparedItems: ImportItem[] = [];
  for (let start = 0; start < items.length; start += HASH_CONCURRENCY) {
    const batch = items.slice(start, start + HASH_CONCURRENCY);
    const results = await Promise.all(batch.map(async (item) => {
      try {
        return { item, hash: await hashFileSha256(item.file) };
      } catch {
        return { item, hash: null };
      }
    }));
    for (const { item, hash } of results) {
      if (!hash) {
        const reason = "We couldn't check this file for duplicates. You can continue without archive duplicate checking.";
        item.preparationError = reason;
        preparationErrors.push({ file: item.file, reason });
      } else {
        item.contentHash = hash;
        if (firstByHash.has(hash)) {
          item.duplicateKind = "batch";
          item.include = false;
        } else {
          firstByHash.add(hash);
        }
      }
      preparedItems.push(item);
      onHashProgress?.(preparedItems.length, items.length);
    }
    await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
  }

  return { items: preparedItems, unsupported, preparationErrors };
}

function sameLocalDay(left: Date, right: Date): boolean {
  return left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate();
}

export function groupImportItems(items: ImportItem[]): ImportGroup[] {
  const ordered = [...items].sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
  const groups: ImportGroup[] = [];
  let current: ImportGroup | null = null;

  for (const item of ordered) {
    const isVideo = VIDEO_MIME_TYPES.includes(item.file.type as (typeof VIDEO_MIME_TYPES)[number]);
    const canJoin = !isVideo
      && current !== null
      && current.items.length < MAX_IMAGES_PER_MOMENT
      && sameLocalDay(current.occurredAt, item.occurredAt)
      && item.occurredAt.getTime() - current.items[current.items.length - 1].occurredAt.getTime() <= GROUP_GAP_MS;

    if (!canJoin) {
      current = { id: `group-${item.id}`, occurredAt: item.occurredAt, items: [] };
      groups.push(current);
    }
    const targetGroup = current;
    if (!targetGroup) continue;
    targetGroup.items.push(item);
    if (isVideo) current = null;
  }

  return groups;
}