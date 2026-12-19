// Some browsers never call the encoder callback under memory pressure.
function encodePreview(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => resolve(null), 8000);
    try {
      canvas.toBlob((blob) => {
        window.clearTimeout(timeout);
        resolve(blob);
      }, "image/jpeg", quality);
    } catch {
      window.clearTimeout(timeout);
      resolve(null);
    }
  });
}

function waitForMediaEvent(
  media: HTMLImageElement | HTMLVideoElement,
  event: "load" | "loadeddata" | "seeked",
  start: () => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    function cleanup() {
      window.clearTimeout(timeout);
      media.removeEventListener(event, onReady);
      media.removeEventListener("error", onError);
    }
    function onReady() {
      cleanup();
      resolve();
    }
    function onError() {
      cleanup();
      reject(new Error("Media preview could not be decoded"));
    }
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Media preview timed out"));
    }, 8000);
    media.addEventListener(event, onReady);
    media.addEventListener("error", onError);
    try {
      start();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function createVideoPoster(file: File): Promise<Blob | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  const sourceUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;

  try {
    await waitForMediaEvent(video, "loadeddata", () => {
      video.src = sourceUrl;
    });

    const seekTime = Number.isFinite(video.duration) && video.duration > 0
      ? Math.min(1, video.duration / 2)
      : 0;
    if (seekTime > 0) {
      await waitForMediaEvent(video, "seeked", () => {
        video.currentTime = seekTime;
      });
    }

    if (!video.videoWidth || !video.videoHeight) return null;

    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await encodePreview(canvas, 0.78);
  } catch {
    return null;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(sourceUrl);
  }
}

export async function createTinyPreview(file: File): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const sourceUrl = URL.createObjectURL(file);
  const image = file.type.startsWith("video/") ? document.createElement("video") : new Image();
  if (image instanceof HTMLVideoElement) {
    image.preload = "auto";
    image.muted = true;
    image.playsInline = true;
  }
  try {
    await waitForMediaEvent(image, image instanceof HTMLVideoElement ? "loadeddata" : "load", () => {
      image.src = sourceUrl;
    });
    if (image instanceof HTMLVideoElement) {
      const seekTime = Number.isFinite(image.duration) && image.duration > 0
        ? Math.min(0.5, image.duration / 2)
        : 0;
      if (seekTime > 0) {
        await waitForMediaEvent(image, "seeked", () => {
          image.currentTime = seekTime;
        });
      }
    }
    const width = image instanceof HTMLVideoElement ? image.videoWidth : image.naturalWidth;
    const height = image instanceof HTMLVideoElement ? image.videoHeight : image.naturalHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, 32 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.62);
    return dataUrl.length <= 5000 ? dataUrl : null;
  } catch {
    return null;
  } finally {
    image.removeAttribute("src");
    if (image instanceof HTMLVideoElement) image.load();
    URL.revokeObjectURL(sourceUrl);
  }
}

export async function createImageDerivative(file: File, variant: "thumbnail" | "display"): Promise<Blob | null> {
  if (typeof document === "undefined" || !file.type.startsWith("image/")) return null;
  const sourceUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await waitForMediaEvent(image, "load", () => {
      image.src = sourceUrl;
    });
    const scale = Math.min(1, (variant === "thumbnail" ? 640 : 1600) / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await encodePreview(canvas, variant === "thumbnail" ? 0.78 : 0.86);
  } catch {
    return null;
  } finally {
    image.removeAttribute("src");
    URL.revokeObjectURL(sourceUrl);
  }
}
