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

/** Browser-side WebP thumbnail; HEIC files that cannot be decoded simply skip it. */
async function buildThumbnail(file: File): Promise<ThumbnailInfo | null> {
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
  file: File,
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

export function createUploadItems(files: File[]): UploadItem[] {
  return files.map((file) => ({
    id: crypto.randomUUID(),
    file,
    previewUrl: URL.createObjectURL(file),
    status: "queued",
    progress: 0,
  }));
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
  const prepared = await mapWithConcurrency(items, PREPARE_CONCURRENCY, async (item) => {
    const [thumbnail, dimensions] = await Promise.all([
      buildThumbnail(item.file),
      readDimensions(item.file),
    ]);
    return { item, thumbnail, dimensions };
  });

  const intents = await api.moments.createUploadIntents(
    momentId,
    prepared.map(({ item, thumbnail, dimensions }) => ({
      clientId: item.id,
      filename: item.file.name,
      mimeType: item.file.type,
      size: item.file.size,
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
  let failed = 0;

  for (const intent of intents) {
    const entry = prepared.find((candidate) => candidate.item.id === intent.clientId);
    if (!entry) continue;

    onItemChange(entry.item.id, {
      status: "uploading",
      progress: 0,
      assetId: intent.assetId,
    });

    try {
      await putWithProgress(
        intent.originalUploadUrl,
        entry.item.file,
        entry.item.file.type || "application/octet-stream",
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
