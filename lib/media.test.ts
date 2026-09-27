import { describe, expect, it, vi, beforeEach } from "vitest";
import { validateUpload } from "./media";
import { fetchViewUrls } from "./upload-client";
import { mediaPosterKey, stripVariantSuffix } from "./media-variants";
import { fetchApi } from "@/lib/api-client";

vi.mock("@/lib/api-client", () => ({
  fetchApi: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("validateUpload", () => {
  it("accepts a jpeg photo under the limit", () => {
    expect(validateUpload("moment_image", "image/jpeg", 1024)).toBeNull();
  });

  it("rejects unsupported image types", () => {
    expect(validateUpload("moment_image", "image/gif", 1024)).toMatch(/JPEG/);
  });

  it("rejects oversized video", () => {
    expect(validateUpload("moment_video", "video/mp4", 90 * 1024 * 1024)).toMatch(/80 MB/);
  });

  it("requests the correct media variant purpose from the signed URL API", async () => {
    vi.mocked(fetchApi).mockResolvedValue({ urls: { "families/demo/cover.jpg": "https://cdn.example.com/cover.jpg" } });

    await fetchViewUrls("11111111-1111-4111-8111-111111111111", ["families/demo/cover.jpg"], {
      purpose: "display",
    });

    const [input, init] = vi.mocked(fetchApi).mock.calls.at(-1)!;
    expect(input).toBe("/api/media/view-urls");
    expect(init).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json" } });
    const body = JSON.parse(String(init?.body));
    expect(body.objectKeys).toEqual(["families/demo/cover.jpg"]);
    expect(body.purpose).toBe("display");
  });

  it("requests a poster object for video thumbnails", async () => {
    vi.mocked(fetchApi).mockResolvedValue({ urls: { "families/demo/videos/clip.mp4": "https://cdn.example.com/clip-poster.jpg" } });

    await fetchViewUrls("11111111-1111-4111-8111-111111111111", ["families/demo/videos/clip.mp4"], {
      purpose: "thumbnail",
    });

    const [, init] = vi.mocked(fetchApi).mock.calls.at(-1)!;
    const body = JSON.parse(String(init?.body));
    expect(body.objectKeys).toEqual(["families/demo/videos/clip.mp4"]);
    expect(body.purpose).toBe("thumbnail");
  });

  it("keeps the original video extension separate from its poster key", () => {
    const originalKey = "families/demo/videos/clip.mp4";
    expect(mediaPosterKey(originalKey)).toBe("families/demo/videos/clip-poster.jpg");
    expect(stripVariantSuffix("families/demo/cover-thumbnail.jpg")).toBe("families/demo/cover.jpg");
  });
});
