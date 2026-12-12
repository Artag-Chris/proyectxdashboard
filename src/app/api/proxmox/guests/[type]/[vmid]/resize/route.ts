import { NextResponse } from "next/server";
import {
  getProxmoxClient,
  jsonError,
  parseGuestType,
  parseVmid,
} from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);
    const body = (await req.json()) as { disk?: string; size?: string };

    if (!body.disk?.trim() || !body.size?.trim()) {
      return NextResponse.json(
        { error: "Los campos 'disk' (ej. scsi0/rootfs) y 'size' (ej. +20G) son requeridos." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.resizeDisk(
      type,
      vmid,
      body.disk.trim(),
      body.size.trim()
    );
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return jsonError(err);
  }
}
