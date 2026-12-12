export interface StorageBucket {
  name: string;
  createdAt: string | null;
}

export interface StorageFileItem {
  key: string;
  name: string;
  size: number;
  lastModified: string | null;
  etag: string;
}

export interface StorageBucketsResponse {
  defaultBucket: string;
  endpoint: string;
  buckets: StorageBucket[];
}

export interface StorageObjectsResponse {
  bucket: string;
  prefix: string;
  folders: string[];
  files: StorageFileItem[];
}

const DIRECT_PROXY_LIMIT = 4 * 1024 * 1024; // 4 MB (Vercel serverless limit is 4.5 MB)
const MULTIPART_THRESHOLD = 80 * 1024 * 1024; // 80 MB (Cloudflare single request limit is 100 MB)
const CHUNK_SIZE = 25 * 1024 * 1024; // 25 MB per S3 multipart chunk

async function storageFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/storage${path}`, {
    ...init,
    cache: "no-store",
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // ignore
  }
  if (!res.ok) {
    const errObj = data as { error?: string } | null;
    throw new Error(errObj?.error || `Error ${res.status} en Storage`);
  }
  return data as T;
}

function buildKey(prefix: string, filename: string): string {
  const safePrefix = prefix
    ? prefix.replace(/^\/+/, "").replace(/\/?$/, "/")
    : "";
  const cleanName = filename.replace(/[/\\]/g, "_");
  return `${safePrefix}${cleanName}`;
}

function xhrPut(
  url: string,
  body: Blob,
  contentType: string | null,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ etag: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    if (contentType) {
      xhr.setRequestHeader("Content-Type", contentType);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(ev.loaded, ev.total);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const rawEtag = xhr.getResponseHeader("ETag") || "";
        resolve({ etag: rawEtag.replace(/"/g, "") });
      } else {
        reject(new Error(`Error HTTP ${xhr.status} subiendo directamente a S3`));
      }
    };
    xhr.onerror = () =>
      reject(new Error("Error de red/CORS subiendo directamente a Storage S3"));
    xhr.send(body);
  });
}

export const storageApi = {
  getBuckets: () => storageFetch<StorageBucketsResponse>("/buckets"),

  createBucket: (name: string) =>
    storageFetch<{ ok: boolean; name: string }>("/buckets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }),

  listObjects: (bucket: string, prefix = "") =>
    storageFetch<StorageObjectsResponse>(
      `/objects?bucket=${encodeURIComponent(bucket)}&prefix=${encodeURIComponent(prefix)}`
    ),

  uploadFile: async (
    bucket: string,
    prefix: string,
    file: File,
    onProgress?: (pct: number) => void
  ) => {
    const key = buildKey(prefix, file.name);
    const contentType = file.type || "application/octet-stream";

    // 1. Small files (<= 4 MB): fast upload via Next.js route
    if (file.size <= DIRECT_PROXY_LIMIT) {
      onProgress?.(20);
      const form = new FormData();
      form.append("bucket", bucket);
      form.append("prefix", prefix);
      form.append("file", file);
      const res = await storageFetch<{
        ok: boolean;
        bucket: string;
        key: string;
        size: number;
      }>("/objects", { method: "POST", body: form });
      onProgress?.(100);
      return res;
    }

    // 2. Medium files (4 MB - 80 MB): single presigned PUT directly to S3
    if (file.size <= MULTIPART_THRESHOLD) {
      const { url } = await storageFetch<{ url: string }>("/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bucket, key, contentType }),
      });
      await xhrPut(url, file, contentType, (loaded, total) => {
        onProgress?.(Math.round((loaded / total) * 100));
      });
      onProgress?.(100);
      return { ok: true, bucket, key, size: file.size };
    }

    // 3. Large files (> 80 MB): S3 Multipart Upload in 25 MB chunks
    const { uploadId } = await storageFetch<{ uploadId: string }>("/multipart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "init", bucket, key, contentType }),
    });

    const parts: Array<{ PartNumber: number; ETag: string }> = [];
    const totalParts = Math.ceil(file.size / CHUNK_SIZE);

    try {
      for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
        const start = (partNumber - 1) * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, file.size);
        const chunk = file.slice(start, end);

        const { url } = await storageFetch<{ url: string }>("/multipart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "sign-part",
            bucket,
            key,
            uploadId,
            partNumber,
          }),
        });

        const { etag } = await xhrPut(url, chunk, null, (loaded) => {
          const overall = Math.min(
            99,
            Math.round(((start + loaded) / file.size) * 100)
          );
          onProgress?.(overall);
        });

        parts.push({ PartNumber: partNumber, ETag: etag });
      }

      await storageFetch<{ ok: boolean }>("/multipart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete",
          bucket,
          key,
          uploadId,
          parts,
        }),
      });
      onProgress?.(100);
      return { ok: true, bucket, key, size: file.size };
    } catch (err) {
      await storageFetch("/multipart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "abort", bucket, key, uploadId }),
      }).catch(() => undefined);
      throw err;
    }
  },

  deleteObject: (bucket: string, key: string) =>
    storageFetch<{ ok: boolean }>(
      `/objects?bucket=${encodeURIComponent(bucket)}&key=${encodeURIComponent(key)}`,
      { method: "DELETE" }
    ),

  getPresignedUrl: (bucket: string, key: string, expires = 86400) =>
    storageFetch<{ url: string; expiresIn: number }>(
      `/presign?bucket=${encodeURIComponent(bucket)}&key=${encodeURIComponent(key)}&expires=${expires}`
    ),

  fileUrl: (bucket: string, key: string, download = false) =>
    `/api/storage/file?bucket=${encodeURIComponent(bucket)}&key=${encodeURIComponent(key)}${
      download ? "&download=1" : ""
    }`,
};
