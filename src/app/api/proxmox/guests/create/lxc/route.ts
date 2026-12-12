import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body?.hostname || !body?.ostemplate || !body?.password) {
      return NextResponse.json(
        { error: "Los campos 'hostname', 'ostemplate' y 'password' son requeridos." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.createLxc({
      vmid: body.vmid ? Number(body.vmid) : undefined,
      hostname: String(body.hostname).trim(),
      ostemplate: String(body.ostemplate).trim(),
      password: String(body.password),
      cores: body.cores ? Number(body.cores) : undefined,
      memory: body.memory ? Number(body.memory) : undefined,
      swap: body.swap !== undefined && body.swap !== "" ? Number(body.swap) : undefined,
      diskGb: body.diskGb ? Number(body.diskGb) : undefined,
      storage: body.storage ? String(body.storage).trim() : undefined,
      bridge: body.bridge ? String(body.bridge).trim() : undefined,
      ip: body.ip ? String(body.ip).trim() : undefined,
      gateway: body.gateway ? String(body.gateway).trim() : undefined,
      nameserver: body.nameserver ? String(body.nameserver).trim() : undefined,
      unprivileged: body.unprivileged,
      start: Boolean(body.start),
    });

    const status = await proxmox.waitForTask(result.upid, undefined, 50_000);
    return NextResponse.json({ ok: true, ...result, status });
  } catch (err) {
    return jsonError(err);
  }
}
