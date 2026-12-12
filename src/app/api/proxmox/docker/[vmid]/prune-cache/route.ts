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
    let runFstrim = true;
    try {
      const body = (await req.json()) as { runFstrim?: boolean };
      if (body?.runFstrim === false) runFstrim = false;
    } catch {
      // empty body is fine
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.guestDockerPruneBuildCache(vmid, runFstrim);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
