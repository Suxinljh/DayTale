import { isHeicLike, prepareUploadPayload } from "@/lib/photo-conversion";
import type { UploadPayload } from "@/lib/photo-conversion";
import { api } from "@/services/api-client";

export type UploadStatus = "queued" | "uploading" | "uploaded" | "failed";

export interface UploadItem {
  id: string;
  file: File;
  previewUrl: string;
  status: UploadStatus;
  progress: number;
  error?: string;
  assetId?: string;
}

interface ThumbnailInfo {
  blob: Blob;
  width: number;
  height: number;
}

const THUMBNAIL_MAX_EDGE = 1600;
/**
 * Decoding is the memory peak: a 30-file batch would otherwise hold 30 full-size
 * bitmaps plus 30 canvases at once. Three at a time keeps the spike bounded
 * without making the batch feel slow.
 */
const PREPARE_CONCURRENCY = 3;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await run(items[index]!);
    }
  });

  await Promise.all(workers);
  return results;
}

/**
 * HEIC is converted once per file and reused: the preview, the intent and the
 * PUT all read the same JPEG. Keyed by the File object so it is collected with
 * the upload.
 */
const payloads = new WeakMap<File, Promise<UploadPayload>>();

export function preparePayload(file: File): Promise<UploadPayload> {
  let payload = payloads.get(file);
  if (!payload) {
    payload = prepareUploadPayload(file);
    payloads.set(file, payload);
  }
  return payload;
}

/** One conversion at a time: previews must not compete with the upload itself. */
let previewQueue: Promise<void> = Promise.resolve();

/** Browser-side WebP thumbnail; a file that cannot be decoded simply skips it. */
async function buildThumbnail(file: Blob): Promise<ThumbnailInfo | null> {
  if (!("createImageBitmap" in window)) return null;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, THUMBNAIL_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.82),
    );

    return blob ? { blob, width, height } : null;
  } catch {
    return null;
  }
}

async function readDimensions(
  file: Blob,
): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

function putWithProgress(
  url: string,
  payload: Blob,
  contentType: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`上传失败（${xhr.status}）`));
    xhr.onerror = () => reject(new Error("上传时网络出错。"));
    xhr.send(payload);
  });
}

/**
 * HEIC cannot be shown by Chrome or Firefox, so those previews are swapped for
 * the converted JPEG as soon as it exists; other formats keep the raw object URL.
 */
export function createUploadItems(
  files: File[],
  onPreview?: (id: string, previewUrl: string) => void,
): UploadItem[] {
  return files.map((file) => {
    const item: UploadItem = {
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
      status: "queued",
      progress: 0,
    };

    if (isHeicLike(file) && onPreview) {
      const previous = item.previewUrl;
      previewQueue = previewQueue.then(async () => {
        try {
          const payload = await preparePayload(file);
          const preview = URL.createObjectURL(payload.blob);
          URL.revokeObjectURL(previous);
          onPreview(item.id, preview);
        } catch {
          // The original preview stays; the failure surfaces when uploading.
        }
      });
    }

    return item;
  });
}

/**
 * Draft → intents → direct PUT to R2 → complete.
 * Individual failures never block the rest of the batch.
 */
export async function uploadPhotos(
  momentId: string,
  items: UploadItem[],
  onItemChange: (id: string, patch: Partial<UploadItem>) => void,
): Promise<{ uploaded: number; failed: number }> {
  // The intent has to declare the thumbnail's dimensions and byte size (quota
  // reservation + presigned key), so the thumbnail is prepared before the
  // intent — but only a few files at a time.
  let failed = 0;

  const prepared = await mapWithConcurrency(items, PREPARE_CONCURRENCY, async (item) => {
    try {
      const payload = await preparePayload(item.file);
      const [thumbnail, dimensions] = await Promise.all([
        buildThumbnail(payload.blob),
        readDimensions(payload.blob),
      ]);
      return { item, payload, thumbnail, dimensions, error: undefined };
    } catch (error) {
      failed += 1;
      onItemChange(item.id, {
        status: "failed",
        error: error instanceof Error ? error.message : "照片处理失败。",
      });
      return { item, payload: null, thumbnail: null, dimensions: null, error };
    }
  });

  const ready = prepared.filter(
    (entry): entry is typeof entry & { payload: UploadPayload } => entry.payload !== null,
  );

  // Every file failed to prepare: the intent schema rejects an empty batch.
  if (ready.length === 0) return { uploaded: 0, failed };

  const intents = await api.moments.createUploadIntents(
    momentId,
    ready.map(({ item, payload, thumbnail, dimensions }) => ({
      clientId: item.id,
      filename: payload.filename,
      mimeType: payload.mimeType,
      size: payload.blob.size,
      width: dimensions?.width,
      height: dimensions?.height,
      thumbnail: thumbnail
        ? {
            mimeType: "image/webp",
            size: thumbnail.blob.size,
            width: thumbnail.width,
            height: thumbnail.height,
          }
        : undefined,
    })),
  );

  let uploaded = 0;

  for (const intent of intents) {
    const entry = ready.find((candidate) => candidate.item.id === intent.clientId);
    if (!entry) continue;

    onItemChange(entry.item.id, {
      status: "uploading",
      progress: 0,
      assetId: intent.assetId,
    });

    try {
      await putWithProgress(
        intent.originalUploadUrl,
        entry.payload.blob,
        entry.payload.mimeType || "application/octet-stream",
        (progress) => onItemChange(entry.item.id, { progress }),
      );

      if (intent.thumbnailUploadUrl && entry.thumbnail) {
        await putWithProgress(
          intent.thumbnailUploadUrl,
          entry.thumbnail.blob,
          "image/webp",
          () => undefined,
        );
      }

      await api.assets.complete(intent.assetId);
      // The converted bytes are not needed once the object is in R2.
      payloads.delete(entry.item.file);
      onItemChange(entry.item.id, { status: "uploaded", progress: 100 });
      uploaded += 1;
    } catch (error) {
      failed += 1;
      onItemChange(entry.item.id, {
        status: "failed",
        error: error instanceof Error ? error.message : "上传失败。",
      });
    }
  }

  return { uploaded, failed };
}
