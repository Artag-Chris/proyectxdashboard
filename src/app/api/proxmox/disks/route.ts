import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const proxmox = getProxmoxClient();
    const disks = await proxmox.listNodeDisks();
    return NextResponse.json(disks);
  } catch (err) {
    return jsonError(err);
  }
}
