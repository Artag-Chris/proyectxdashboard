import { NextResponse } from "next/server";
import {
  getObjectResponse,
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
    const download = searchParams.get("download") === "1";

    if (!key) {
      return NextResponse.json(
        { error: "El parámetro 'key' es requerido." },
        { status: 400 }
      );
    }

    const obj = await getObjectResponse(bucket, key);
    if (!obj.Body) {
      return NextResponse.json({ error: "Archivo vacío" }, { status: 404 });
    }

    const bytes = await obj.Body.transformToByteArray();
    const filename = key.split("/").pop() || "archivo";
    const headers = new Headers();
    headers.set("Content-Type", obj.ContentType || "application/octet-stream");
    headers.set("Content-Length", String(bytes.byteLength));
    headers.set("Cache-Control", "private, max-age=300");
    if (download) {
      headers.set(
        "Content-Disposition",
        `attachment; filename="${filename.replace(/"/g, "")}"`
      );
    } else {
      headers.set(
        "Content-Disposition",
        `inline; filename="${filename.replace(/"/g, "")}"`
      );
    }

    return new NextResponse(Buffer.from(bytes), { status: 200, headers });
  } catch (err) {
    return storageJsonError(err);
  }
}
