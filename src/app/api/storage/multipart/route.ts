import { NextResponse } from "next/server";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  getPresignedPartUrl,
  getStorageConfig,
  initMultipartUpload,
  storageJsonError,
} from "@/lib/storage-client";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const cfg = getStorageConfig();
    const body = (await req.json()) as {
      action?: "init" | "sign-part" | "complete" | "abort";
      bucket?: string;
      key?: string;
      contentType?: string;
      uploadId?: string;
      partNumber?: number;
      parts?: Array<{ PartNumber: number; ETag: string }>;
    };

    const bucket = body.bucket?.trim() || cfg.defaultBucket;
    const key = body.key?.trim() || "";
    if (!body.action || !key) {
      return NextResponse.json(
        { error: "Los campos 'action' y 'key' son requeridos." },
        { status: 400 }
      );
    }

    if (body.action === "init") {
      const res = await initMultipartUpload(
        bucket,
        key,
        body.contentType || "application/octet-stream"
      );
      return NextResponse.json(res);
    }

    if (!body.uploadId) {
      return NextResponse.json(
        { error: "El campo 'uploadId' es requerido." },
        { status: 400 }
      );
    }

    if (body.action === "sign-part") {
      const partNumber = Number(body.partNumber);
      if (!Number.isInteger(partNumber) || partNumber < 1) {
        return NextResponse.json(
          { error: "partNumber inválido." },
          { status: 400 }
        );
      }
      const url = await getPresignedPartUrl(bucket, key, body.uploadId, partNumber);
      return NextResponse.json({ url, partNumber });
    }

    if (body.action === "complete") {
      if (!Array.isArray(body.parts) || body.parts.length === 0) {
        return NextResponse.json(
          { error: "Se requiere la lista de 'parts'." },
          { status: 400 }
        );
      }
      const res = await completeMultipartUpload(
        bucket,
        key,
        body.uploadId,
        body.parts
      );
      return NextResponse.json(res);
    }

    if (body.action === "abort") {
      const res = await abortMultipartUpload(bucket, key, body.uploadId);
      return NextResponse.json(res);
    }

    return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
  } catch (err) {
    return storageJsonError(err);
  }
}
