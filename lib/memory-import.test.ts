import { describe, expect, it } from "vitest";
import { analyzeSelectedFiles, groupImportItems, markArchiveDuplicates, parseExifDate, type ImportItem } from "./memory-import";

function item(id: string, type: string, time: string): ImportItem {
  const date = new Date(time);
  return {
    id,
    file: new File([id], id, { type, lastModified: date.getTime() }),
    occurredAt: date,
    captureSource: "file",
    contentHash: id,
    include: true,
    archiveChecked: false,
  };
}

describe("Memory Inbox import planner", () => {
  it("applies embedded EXIF timezone offsets", () => {
    expect(parseExifDate("2026:09:20 10:00:00", "+02:00")?.toISOString())
      .toBe("2026-09-20T08:00:00.000Z");
  });

  it("groups photo bursts by day and 90-minute proximity, capped at eight photos", () => {
    const items = Array.from({ length: 9 }, (_, index) =>
      item(`photo-${index}`, "image/jpeg", `2026-09-20T10:${String(index * 5).padStart(2, "0")}:00`),
    );
    items.push(item("later", "image/jpeg", "2026-09-20T13:00:00"));

    expect(groupImportItems(items).map((group) => group.items.length)).toEqual([8, 1, 1]);
  });

  it("keeps videos as individual memories", () => {
    const groups = groupImportItems([
      item("photo-a", "image/jpeg", "2026-09-20T10:00:00"),
      item("video", "video/mp4", "2026-09-20T10:05:00"),
      item("photo-b", "image/jpeg", "2026-09-20T10:10:00"),
    ]);
    expect(groups.map((group) => group.items.map(({ id }) => id))).toEqual([
      ["photo-a"],
      ["video"],
      ["photo-b"],
    ]);
  });

  it("accepts supported MP4 and MOV videos as upload items", async () => {
    const result = await analyzeSelectedFiles([
      new File(["mp4"], "clip.mp4", { type: "video/mp4" }),
      new File(["mov"], "clip.mov", { type: "video/quicktime" }),
    ]);

    expect(result.items).toHaveLength(2);
    expect(result.items.map((item) => item.file.type)).toEqual(["video/mp4", "video/quicktime"]);
    expect(result.unsupported).toHaveLength(0);
  });

  it("matches archive duplicates by fingerprint regardless of proposed date", () => {
    const selected = item("hash-photo", "image/jpeg", "2026-09-21T10:00:00");
    const result = markArchiveDuplicates([selected], {
      "hash-photo": { occurredAt: "2026-08-20T10:00:00.000Z", momentId: "existing-moment" },
    });
    expect(result[0].duplicateKind).toBe("archive");
    expect(result[0].include).toBe(false);
    expect(result[0].existingDate).toBe("2026-08-20T10:00:00.000Z");
  });

  it("marks byte-identical files as current-batch duplicates regardless of filename", async () => {
    const captured = new Date("2026-09-20T10:00:00").getTime();
    const first = new File(["same"], "first.jpg", { type: "image/jpeg", lastModified: captured });
    const second = new File(["same"], "renamed.jpg", { type: "image/jpeg", lastModified: captured });
    const result = await analyzeSelectedFiles([first, second], new Date("2026-09-27T09:00:00"));

    expect(result.items).toHaveLength(2);
    expect(result.items.map(({ duplicateKind }) => duplicateKind)).toEqual([undefined, "batch"]);
    expect(result.items.map(({ include }) => include)).toEqual([true, false]);
  });

  it("does not classify same-size different files as duplicates", async () => {
    const first = new File(["photo a"], "same.jpg", { type: "image/jpeg" });
    const second = new File(["photo b"], "same.jpg", { type: "image/jpeg" });
    const result = await analyzeSelectedFiles([first, second]);
    expect(first.size).toBe(second.size);
    expect(result.items.map(({ duplicateKind }) => duplicateKind)).toEqual([undefined, undefined]);
  });

  it("reports unsupported files instead of failing the full selection", async () => {
    const result = await analyzeSelectedFiles([
      new File(["ok"], "photo.jpg", { type: "image/jpeg" }),
      new File(["no"], "animation.gif", { type: "image/gif" }),
    ]);
    expect(result.items).toHaveLength(1);
    expect(result.unsupported).toHaveLength(1);
  });
});