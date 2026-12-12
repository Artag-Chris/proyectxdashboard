import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError, parseVmid } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  req: Request,
  context: { params: Promise<{ vmid: string }> }
) {
  try {
    const { vmid: rawVmid } = await context.params;
    const vmid = parseVmid(rawVmid);
    const { searchParams } = new URL(req.url);
    const includeStats = searchParams.get("stats") !== "false";

    const proxmox = getProxmoxClient();
    const containers = await proxmox.guestListDockerContainers(vmid, includeStats);
    return NextResponse.json({ vmid, containers });
  } catch (err) {
    return jsonError(err);
  }
}
