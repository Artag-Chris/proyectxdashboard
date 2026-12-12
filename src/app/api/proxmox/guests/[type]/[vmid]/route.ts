import { NextResponse } from "next/server";
import {
  getProxmoxClient,
  jsonError,
  parseGuestType,
  parseVmid,
} from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);
    const proxmox = getProxmoxClient();

    if (type === "qemu") {
      const [status, config, snapshots] = await Promise.all([
        proxmox.getQemuStatus(vmid),
        proxmox.getQemuConfig(vmid),
        proxmox.listQemuSnapshots(vmid),
      ]);
      let networkInterfaces: unknown = null;
      if (status.status === "running") {
        try {
          networkInterfaces = await proxmox.agentGetNetworkInterfaces(vmid);
        } catch {
          networkInterfaces = null;
        }
      }
      return NextResponse.json({
        vmid,
        type,
        status,
        config,
        snapshots,
        networkInterfaces,
      });
    } else {
      const [status, config, snapshots] = await Promise.all([
        proxmox.getLxcStatus(vmid),
        proxmox.getLxcConfig(vmid),
        proxmox.listLxcSnapshots(vmid),
      ]);
      return NextResponse.json({ vmid, type, status, config, snapshots });
    }
  } catch (err) {
    return jsonError(err);
  }
}
