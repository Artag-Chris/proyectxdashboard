import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";

export interface StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  defaultBucket: string;
}

export function getStorageConfig(): StorageConfig {
  const endpoint = process.env.STORAGE_ENDPOINT?.trim();
  const accessKeyId = process.env.STORAGE_ACCESS_KEY?.trim();
  const secretAccessKey = process.env.STORAGE_SECRET_KEY?.trim();
  const region = process.env.STORAGE_REGION?.trim() || "us-east-1";
  const defaultBucket = process.env.STORAGE_DEFAULT_BUCKET?.trim() || "general";

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Falta configurar Storage S3 en el servidor. Define STORAGE_ENDPOINT, STORAGE_ACCESS_KEY y STORAGE_SECRET_KEY en .env.local o Vercel."
    );
  }

  return { endpoint, region, accessKeyId, secretAccessKey, defaultBucket };
}

export function getS3Client(): S3Client {
  const cfg = getStorageConfig();
  return new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
}

export function storageJsonError(err: unknown, status = 500) {
  const message = err instanceof Error ? err.message : String(err);
  const code = message.includes("Falta configurar Storage") ? 503 : status;
  return NextResponse.json({ error: message }, { status: code });
}

export async function ensureBucketCors(bucket: string) {
  const s3 = getS3Client();
  await s3.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedHeaders: ["*"],
            AllowedMethods: ["GET", "PUT", "POST", "DELETE", "HEAD"],
            AllowedOrigins: ["*"],
            ExposeHeaders: ["ETag"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    })
  );
}

export async function listBuckets() {
  const s3 = getS3Client();
  const res = await s3.send(new ListBucketsCommand({}));
  return (res.Buckets ?? []).map((b) => ({
    name: b.Name || "",
    createdAt: b.CreationDate ? b.CreationDate.toISOString() : null,
  }));
}

export async function createBucket(name: string) {
  const clean = name.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  if (clean.length < 3 || clean.length > 63) {
    throw new Error(
      "El nombre del bucket debe tener entre 3 y 63 caracteres (letras minúsculas, números y guiones)."
    );
  }
  const s3 = getS3Client();
  await s3.send(new CreateBucketCommand({ Bucket: clean }));
  try {
    await ensureBucketCors(clean);
  } catch {
    // non-fatal
  }
  return clean;
}

export async function listObjects(bucket: string, prefix = "") {
  const s3 = getS3Client();
  const res = await s3.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix || undefined,
      Delimiter: "/",
      MaxKeys: 500,
    })
  );

  const folders = (res.CommonPrefixes ?? [])
    .map((p) => p.Prefix || "")
    .filter(Boolean);

  const files = (res.Contents ?? [])
    .filter((obj) => obj.Key && obj.Key !== prefix)
    .map((obj) => ({
      key: obj.Key || "",
      name: (obj.Key || "").slice(prefix.length),
      size: obj.Size ?? 0,
      lastModified: obj.LastModified ? obj.LastModified.toISOString() : null,
      etag: obj.ETag?.replace(/"/g, "") || "",
    }))
    .sort((a, b) => {
      if (!a.lastModified || !b.lastModified) return a.name.localeCompare(b.name);
      return b.lastModified.localeCompare(a.lastModified);
    });

  return { bucket, prefix, folders, files };
}

export async function uploadObject(
  bucket: string,
  key: string,
  body: Buffer | Uint8Array,
  contentType: string
) {
  const s3 = getS3Client();
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType || "application/octet-stream",
    })
  );
  return { bucket, key, size: body.byteLength, contentType };
}

export async function deleteObject(bucket: string, key: string) {
  const s3 = getS3Client();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  return { ok: true, bucket, key };
}

export async function getObjectResponse(bucket: string, key: string) {
  const s3 = getS3Client();
  return s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
}

export async function getPresignedDownloadUrl(
  bucket: string,
  key: string,
  expiresIn = 86400
) {
  const s3 = getS3Client();
  const safeExpires = Math.min(Math.max(expiresIn, 60), 604800);
  return getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: key }),
    { expiresIn: safeExpires }
  );
}

export async function getPresignedUploadUrl(
  bucket: string,
  key: string,
  contentType = "application/octet-stream",
  expiresIn = 900
) {
  const s3 = getS3Client();
  return getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn }
  );
}

// ---------- Multipart Upload (for large files > 90 MB) ----------
export async function initMultipartUpload(
  bucket: string,
  key: string,
  contentType = "application/octet-stream"
) {
  const s3 = getS3Client();
  const res = await s3.send(
    new CreateMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    })
  );
  if (!res.UploadId) throw new Error("No se obtuvo UploadId del servidor S3.");
  return { uploadId: res.UploadId, bucket, key };
}

export async function getPresignedPartUrl(
  bucket: string,
  key: string,
  uploadId: string,
  partNumber: number
) {
  const s3 = getS3Client();
  return getSignedUrl(
    s3,
    new UploadPartCommand({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
    }),
    { expiresIn: 900 }
  );
}

export async function completeMultipartUpload(
  bucket: string,
  key: string,
  uploadId: string,
  parts: Array<{ PartNumber: number; ETag: string }>
) {
  const s3 = getS3Client();
  await s3.send(
    new CompleteMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: parts.sort((a, b) => a.PartNumber - b.PartNumber),
      },
    })
  );
  return { ok: true, bucket, key };
}

export async function abortMultipartUpload(
  bucket: string,
  key: string,
  uploadId: string
) {
  const s3 = getS3Client();
  await s3.send(
    new AbortMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      UploadId: uploadId,
    })
  );
  return { ok: true };
}
