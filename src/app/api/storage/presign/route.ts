import { NextResponse } from "next/server";
import {
  getPresignedDownloadUrl,
  getPresignedUploadUrl,
  getStorageConfig,
  storageJsonError,
} from "@/lib/storage-client";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const cfg = getStorageConfig();
    const { searchParams } = new URL(req.url);
    const bucket = searchParams.get("bucket")?.trim() || cfg.defaultBucket;
    const key = searchParams.get("key") || "";
    const expires = Number(searchParams.get("expires") || 86400);

    if (!key) {
      return NextResponse.json(
        { error: "El parámetro 'key' es requerido." },
        { status: 400 }
      );
    }

    const url = await getPresignedDownloadUrl(bucket, key, expires);
    return NextResponse.json({ bucket, key, url, expiresIn: expires });
  } catch (err) {
    return storageJsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const cfg = getStorageConfig();
    const body = (await req.json()) as {
      bucket?: string;
      key?: string;
      contentType?: string;
    };

    const bucket = body.bucket?.trim() || cfg.defaultBucket;
    const key = body.key?.trim();
    if (!key) {
      return NextResponse.json(
        { error: "El campo 'key' es requerido." },
        { status: 400 }
      );
    }

    const url = await getPresignedUploadUrl(
      bucket,
      key,
      body.contentType || "application/octet-stream"
    );
    return NextResponse.json({ bucket, key, url });
  } catch (err) {
    return storageJsonError(err);
  }
}
