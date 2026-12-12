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

    const snapshots =
      type === "qemu"
        ? await proxmox.listQemuSnapshots(vmid)
        : await proxmox.listLxcSnapshots(vmid);

    return NextResponse.json({ vmid, type, snapshots });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);
    const body = (await req.json()) as {
      action?: "create" | "rollback" | "delete";
      snapname?: string;
      description?: string;
      vmstate?: boolean;
    };

    const { action, snapname, description, vmstate } = body;
    if (!action || !snapname?.trim()) {
      return NextResponse.json(
        { error: "Se requiere 'action' (create/rollback/delete) y 'snapname'." },
        { status: 400 }
      );
    }

    const cleanName = snapname.trim();
    const proxmox = getProxmoxClient();
    let upid: string;

    if (type === "qemu") {
      if (action === "create") {
        upid = await proxmox.createQemuSnapshot(
          vmid,
          cleanName,
          description,
          Boolean(vmstate)
        );
      } else if (action === "rollback") {
        upid = await proxmox.rollbackQemuSnapshot(vmid, cleanName);
      } else if (action === "delete") {
        upid = await proxmox.deleteQemuSnapshot(vmid, cleanName);
      } else {
        return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
      }
    } else {
      if (action === "create") {
        upid = await proxmox.createLxcSnapshot(vmid, cleanName, description);
      } else if (action === "rollback") {
        upid = await proxmox.rollbackLxcSnapshot(vmid, cleanName);
      } else if (action === "delete") {
        upid = await proxmox.deleteLxcSnapshot(vmid, cleanName);
      } else {
        return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
      }
    }

    const taskStatus = await proxmox.waitForTask(upid, undefined, 45_000);
    return NextResponse.json({ ok: true, upid, taskStatus });
  } catch (err) {
    return jsonError(err);
  }
}
