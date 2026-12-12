import { NextResponse } from "next/server";
import {
  deleteObject,
  getStorageConfig,
  listObjects,
  storageJsonError,
  uploadObject,
} from "@/lib/storage-client";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const cfg = getStorageConfig();
    const { searchParams } = new URL(req.url);
    const bucket = searchParams.get("bucket")?.trim() || cfg.defaultBucket;
    const prefix = searchParams.get("prefix") || "";
    const data = await listObjects(bucket, prefix);
    return NextResponse.json(data);
  } catch (err) {
    return storageJsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const cfg = getStorageConfig();
    const formData = await req.formData();
    const bucket = String(formData.get("bucket") || cfg.defaultBucket).trim();
    const prefix = String(formData.get("prefix") || "").trim();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Envía un archivo en el campo 'file'." },
        { status: 400 }
      );
    }

    const safePrefix = prefix
      ? prefix.replace(/^\/+/, "").replace(/\/?$/, "/")
      : "";
    const cleanName = file.name.replace(/[/\\]/g, "_");
    const key = `${safePrefix}${cleanName}`;

    const arrayBuffer = await file.arrayBuffer();
    const res = await uploadObject(
      bucket,
      key,
      Buffer.from(arrayBuffer),
      file.type || "application/octet-stream"
    );
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return storageJsonError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const cfg = getStorageConfig();
    const { searchParams } = new URL(req.url);
    const bucket = searchParams.get("bucket")?.trim() || cfg.defaultBucket;
    const key = searchParams.get("key") || "";
    if (!key) {
      return NextResponse.json(
        { error: "El parámetro 'key' es requerido." },
        { status: 400 }
      );
    }
    const res = await deleteObject(bucket, key);
    return NextResponse.json(res);
  } catch (err) {
    return storageJsonError(err);
  }
}
