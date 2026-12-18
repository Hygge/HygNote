import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";

const MAX_EDGE = 1920;
const JPEG_QUALITY = 0.9;

let cachedDataDir = "";

export function extractImageRefs(content: string): string[] {
  const refs: string[] = [];
  const pattern = /!\[[^\]]*]\(([^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content))) {
    refs.push(match[1]);
  }
  return [...new Set(refs)];
}

export async function resolveImageSrc(ref: string): Promise<string> {
  if (/^(https?:|asset:|data:)/i.test(ref)) return ref;
  if (!cachedDataDir) {
    cachedDataDir = await invoke<string>("get_data_dir");
  }
  const abs =
    ref.includes(":") || ref.startsWith("/")
      ? ref
      : await join(cachedDataDir, ref);
  return convertFileSrc(abs);
}

export async function saveImageFile(file: File | Blob): Promise<string> {
  const compressed = await compressImage(file);
  const data = new Uint8Array(await compressed.arrayBuffer());
  const hash = await sha256(data);
  const filename = `${hash}.jpg`;
  return invoke<string>("save_note_image", {
    filename,
    data: Array.from(data),
  });
}

export async function purgeUnusedImages(used: string[], candidates?: string[]): Promise<number> {
  return invoke<number>("purge_unused_images", { used, candidates });
}

export function imageMarkdown(path: string) {
  return `![图片](${path})`;
}

async function compressImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("无法压缩图片");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("压缩失败"))),
      "image/jpeg",
      JPEG_QUALITY
    );
  });
}

async function sha256(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}
