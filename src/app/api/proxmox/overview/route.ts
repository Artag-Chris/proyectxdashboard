import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const proxmox = getProxmoxClient();
    const [nodeStatus, storage, guests, tasks] = await Promise.all([
      proxmox.getNodeStatus(),
      proxmox.getNodeStorage(),
      proxmox.getAllGuestsWithIps(),
      proxmox.getTasks(undefined, 20),
    ]);

    return NextResponse.json({
      node: proxmox.defaultNode,
      protectedVmids: [...proxmox.protectedVmids],
      nodeStatus,
      storage,
      guests,
      tasks,
    });
  } catch (err) {
    return jsonError(err);
  }
}
