import { describe, expect, it } from "vitest";
import { validateUpload } from "./media";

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
});
