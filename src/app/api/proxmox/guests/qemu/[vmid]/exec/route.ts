import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError, parseVmid } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: Request,
  context: { params: Promise<{ vmid: string }> }
) {
  try {
    const { vmid: rawVmid } = await context.params;
    const vmid = parseVmid(rawVmid);
    const body = (await req.json()) as {
      command?: string;
      timeoutMs?: number;
    };

    const command = body.command?.trim();
    if (!command) {
      return NextResponse.json(
        { error: "El campo 'command' es requerido." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.agentExec(vmid, command, {
      timeoutMs: body.timeoutMs ?? 30_000,
    });
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
