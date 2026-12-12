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
      containerName?: string;
      action?: "start" | "stop" | "restart" | "logs";
      tail?: number;
    };

    if (!body.containerName?.trim() || !body.action) {
      return NextResponse.json(
        { error: "Los campos 'containerName' y 'action' son requeridos." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.guestDockerAction(
      vmid,
      body.containerName.trim(),
      body.action,
      body.tail ?? 80
    );
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
