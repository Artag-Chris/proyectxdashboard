import { NextResponse } from "next/server";
import {
  getProxmoxClient,
  jsonError,
  parseGuestType,
  parseVmid,
} from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);
    const proxmox = getProxmoxClient();
    const isProtected = proxmox.isProtected(vmid);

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
        protected: isProtected,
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
      return NextResponse.json({
        vmid,
        type,
        protected: isProtected,
        status,
        config,
        snapshots,
      });
    }
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);
    const { searchParams } = new URL(req.url);
    const forceProtected = searchParams.get("forceProtected") === "true";

    const proxmox = getProxmoxClient();
    const upid = await proxmox.deleteGuest(type, vmid, {
      purge: true,
      forceProtected,
    });
    const status = await proxmox.waitForTask(upid, undefined, 50_000);
    return NextResponse.json({ ok: true, upid, status });
  } catch (err) {
    return jsonError(err);
  }
}
