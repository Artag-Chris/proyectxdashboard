import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body?.name) {
      return NextResponse.json(
        { error: "El campo 'name' es requerido." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.createQemuVm({
      vmid: body.vmid ? Number(body.vmid) : undefined,
      name: String(body.name).trim(),
      cores: body.cores ? Number(body.cores) : undefined,
      sockets: body.sockets ? Number(body.sockets) : undefined,
      memory: body.memory ? Number(body.memory) : undefined,
      diskGb: body.diskGb ? Number(body.diskGb) : undefined,
      storage: body.storage ? String(body.storage).trim() : undefined,
      iso: body.iso ? String(body.iso).trim() : undefined,
      bridge: body.bridge ? String(body.bridge).trim() : undefined,
      ostype: body.ostype ? String(body.ostype).trim() : undefined,
      cloudInit: Boolean(body.cloudInit),
      ip: body.ip ? String(body.ip).trim() : undefined,
      gateway: body.gateway ? String(body.gateway).trim() : undefined,
      ciuser: body.ciuser ? String(body.ciuser).trim() : undefined,
      cipassword: body.cipassword ? String(body.cipassword) : undefined,
      start: Boolean(body.start),
    });

    const status = await proxmox.waitForTask(result.upid, undefined, 50_000);
    return NextResponse.json({ ok: true, ...result, status });
  } catch (err) {
    return jsonError(err);
  }
}
