import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const storage = searchParams.get("storage")?.trim() || "local";

    const proxmox = getProxmoxClient();
    const backups = await proxmox.listStorageContent(storage, "backup");
    return NextResponse.json(backups);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      vmid?: number;
      storage?: string;
      mode?: "snapshot" | "suspend" | "stop";
    };

    const vmid = Number(body.vmid);
    if (!Number.isInteger(vmid) || vmid < 1) {
      return NextResponse.json(
        { error: "El campo 'vmid' es requerido y debe ser un número entero." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const upid = await proxmox.createBackup(vmid, {
      storage: body.storage?.trim() || "local",
      mode: body.mode || "snapshot",
    });
    const status = await proxmox.waitForTask(upid, undefined, 50_000);
    return NextResponse.json({ ok: true, upid, status });
  } catch (err) {
    return jsonError(err);
  }
}
