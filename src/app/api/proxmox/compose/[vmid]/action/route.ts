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
      configFile?: string;
      action?: "up" | "pull_up" | "restart" | "down" | "logs";
    };

    if (!body.configFile?.trim() || !body.action) {
      return NextResponse.json(
        { error: "Los campos 'configFile' y 'action' son requeridos." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.guestComposeAction(
      vmid,
      body.configFile.trim(),
      body.action
    );
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
