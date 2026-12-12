import { NextResponse } from "next/server";
import {
  createBucket,
  getStorageConfig,
  listBuckets,
  storageJsonError,
} from "@/lib/storage-client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cfg = getStorageConfig();
    const buckets = await listBuckets();
    return NextResponse.json({
      defaultBucket: cfg.defaultBucket,
      endpoint: cfg.endpoint,
      buckets,
    });
  } catch (err) {
    return storageJsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { name?: string };
    if (!body?.name?.trim()) {
      return NextResponse.json(
        { error: "El campo 'name' es requerido." },
        { status: 400 }
      );
    }
    const created = await createBucket(body.name);
    return NextResponse.json({ ok: true, name: created });
  } catch (err) {
    return storageJsonError(err);
  }
}
