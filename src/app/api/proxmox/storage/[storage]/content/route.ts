import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ storage: string }> }
) {
  try {
    const { storage } = await context.params;
    const { searchParams } = new URL(req.url);
    const content = searchParams.get("content") as
      | "iso"
      | "vztmpl"
      | "backup"
      | "images"
      | "rootdir"
      | null;

    const proxmox = getProxmoxClient();
    const items = await proxmox.listStorageContent(
      storage || "local",
      content || undefined
    );
    return NextResponse.json(items);
  } catch (err) {
    return jsonError(err);
  }
}
