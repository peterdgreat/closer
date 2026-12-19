import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createImageDerivative, createTinyPreview, createVideoPoster } from "./video-poster";

let stalledAt: "encode" | "decode" | "seek" | null;
let failedAt: "decode" | "seek" | null;
let duration: number;
let contextAvailable: boolean;
let video: TestVideo;

class TestImage extends EventTarget {
  naturalWidth = 1200;
  naturalHeight = 800;

  set src(_value: string) {
    if (stalledAt === "decode") return;
    queueMicrotask(() => this.dispatchEvent(new Event(failedAt === "decode" ? "error" : "load")));
  }

  removeAttribute() {}
}

class TestVideo extends EventTarget {
  videoWidth = 1200;
  videoHeight = 800;
  duration = duration;
  load = vi.fn();
  removeAttribute = vi.fn();
  seek = vi.fn();

  set src(_value: string) {
    if (stalledAt === "decode") return;
    queueMicrotask(() => this.dispatchEvent(new Event(failedAt === "decode" ? "error" : "loadeddata")));
  }

  set currentTime(value: number) {
    this.seek(value);
    // Assigning the current position may never produce a seeked event.
    if (value === 0 || stalledAt === "seek") return;
    queueMicrotask(() => this.dispatchEvent(new Event(failedAt === "seek" ? "error" : "seeked")));
  }
}

const photo = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
const movie = new File(["movie"], "movie.mp4", { type: "video/mp4" });
const preview = "data:image/jpeg;base64,YQ==";
const poster = new Blob(["poster"], { type: "image/jpeg" });
const generators = [
  { name: "photo placeholder", generate: () => createTinyPreview(photo) },
  { name: "video placeholder", generate: () => createTinyPreview(movie) },
  { name: "video poster", generate: () => createVideoPoster(movie) },
  { name: "image derivative", generate: () => createImageDerivative(photo, "thumbnail") },
];

beforeEach(() => {
  vi.useFakeTimers();
  stalledAt = null;
  failedAt = null;
  duration = 10;
  contextAvailable = true;
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("Image", TestImage);
  vi.stubGlobal("HTMLVideoElement", TestVideo);
  vi.stubGlobal("document", {
    createElement(tag: string) {
      if (tag === "video") {
        video = new TestVideo();
        return video;
      }
      return {
        getContext: () => contextAvailable ? { drawImage: vi.fn() } : null,
        toDataURL: () => preview,
        toBlob: (callback: (blob: Blob) => void) => { if (stalledAt !== "encode") callback(poster); },
      };
    },
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-preview");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("optional media previews", () => {
  it.each(generators.slice(2))("releases a stalled $name encoder", async ({ generate }) => {
    stalledAt = "encode";
    const result = generate();
    await vi.advanceTimersByTimeAsync(8000);
    expect(await result).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(generators)("abandons a stalled $name and releases its object URL", async ({ generate }) => {
    stalledAt = "decode";
    const result = generate();
    await vi.advanceTimersByTimeAsync(8000);
    expect(await result).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test-preview");
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(generators)("abandons a failed $name without waiting for the timeout", async ({ generate }) => {
    failedAt = "decode";
    expect(await generate()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(generators.slice(1, 3))("abandons a stalled seek for a $name", async ({ generate }) => {
    stalledAt = "seek";
    const result = generate();
    await vi.advanceTimersByTimeAsync(8000);
    expect(await result).toBeNull();
    expect(video.load).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(generators.slice(1, 3))("handles a $name seek error immediately", async ({ generate }) => {
    failedAt = "seek";
    expect(await generate()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(generators.slice(1, 3))("uses the loaded first frame for a zero-duration $name", async ({ generate }) => {
    duration = 0;
    expect(await generate()).not.toBeNull();
    expect(video.seek).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps successful image and video previews", async () => {
    expect(await createTinyPreview(photo)).toBe(preview);
    expect(await createTinyPreview(movie)).toBe(preview);
    expect(await createVideoPoster(movie)).toBe(poster);
    expect(await createImageDerivative(photo, "thumbnail")).toBe(poster);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(generators)("skips a $name when a canvas context is unavailable", async ({ generate }) => {
    contextAvailable = false;
    expect(await generate()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
});
