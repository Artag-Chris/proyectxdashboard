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

  uploadFile: async (bucket: string, prefix: string, file: File) => {
    const form = new FormData();
    form.append("bucket", bucket);
    form.append("prefix", prefix);
    form.append("file", file);
    return storageFetch<{ ok: boolean; bucket: string; key: string; size: number }>(
      "/objects",
      { method: "POST", body: form }
    );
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
