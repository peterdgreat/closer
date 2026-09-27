import { describe, expect, it } from "vitest";
import { hashFileSha256 } from "./content-hash";

describe("hashFileSha256", () => {
  it("produces the standard SHA-256 digest", async () => {
    expect(await hashFileSha256(new File(["abc"], "vector.txt")))
      .toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("matches byte-identical files with different names and metadata", async () => {
    const first = new File(["same bytes"], "IMG_1234.JPG", { type: "image/jpeg" });
    const renamed = new File(["same bytes"], "ethan-day-one.jpg", { type: "image/jpeg" });
    expect(await hashFileSha256(first)).toBe(await hashFileSha256(renamed));
  });

  it("matches identical video bytes", async () => {
    const first = new File(["video bytes"], "clip-a.mp4", { type: "video/mp4" });
    const renamed = new File(["video bytes"], "family-movie.mp4", { type: "video/mp4" });
    expect(await hashFileSha256(first)).toBe(await hashFileSha256(renamed));
  });

  it("distinguishes different bytes of the same size", async () => {
    const first = new File(["same size a"], "IMG_1234.JPG", { type: "image/jpeg" });
    const different = new File(["same size b"], "IMG_1234.JPG", { type: "image/jpeg" });
    expect(first.size).toBe(different.size);
    expect(await hashFileSha256(first)).not.toBe(await hashFileSha256(different));
  });

  it("processes multi-chunk files and reports bounded progress", async () => {
    const file = new File([new Uint8Array(1024 * 1024 + 9)], "large.bin");
    const progress: number[] = [];
    const hash = await hashFileSha256(file, (done) => progress.push(done));
    expect(hash).toHaveLength(64);
    expect(progress).toEqual([1024 * 1024, file.size]);
  });
});
