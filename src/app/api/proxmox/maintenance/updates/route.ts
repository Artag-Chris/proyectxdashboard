import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const proxmox = getProxmoxClient();
    const updates = await proxmox.getAptUpdates();
    return NextResponse.json(updates);
  } catch (err) {
    return jsonError(err);
  }
}
