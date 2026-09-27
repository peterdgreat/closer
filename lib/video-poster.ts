export async function createVideoPoster(file: File): Promise<Blob | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  const sourceUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Video poster timed out")), 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Video poster could not be decoded"));
      };
      video.src = sourceUrl;
    });

    const seekTime = Number.isFinite(video.duration) && video.duration > 0
      ? Math.min(1, video.duration / 2)
      : 0;
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Video poster seek timed out")), 8000);
      video.onseeked = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Video poster frame could not be decoded"));
      };
      video.currentTime = seekTime;
    });

    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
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
    image.preload = "metadata";
    image.muted = true;
  }
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onloadedmetadata = () => resolve();
      image.onerror = () => reject(new Error("Preview decode failed"));
      image.src = sourceUrl;
    });
    if (image instanceof HTMLVideoElement) {
      await new Promise<void>((resolve) => {
        image.onseeked = () => resolve();
        image.currentTime = Math.min(0.5, Number.isFinite(image.duration) ? image.duration / 2 : 0);
      });
    }
    const width = image instanceof HTMLVideoElement ? image.videoWidth : image.naturalWidth;
    const height = image instanceof HTMLVideoElement ? image.videoHeight : image.naturalHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, 32 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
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
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Image decode failed"));
      image.src = sourceUrl;
    });
    const scale = Math.min(1, (variant === "thumbnail" ? 640 : 1600) / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", variant === "thumbnail" ? 0.78 : 0.86));
  } catch {
    return null;
  } finally {
    image.removeAttribute("src");
    URL.revokeObjectURL(sourceUrl);
  }
}