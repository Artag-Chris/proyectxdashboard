import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError, parseVmid } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _req: Request,
  context: { params: Promise<{ vmid: string }> }
) {
  try {
    const { vmid: rawVmid } = await context.params;
    const vmid = parseVmid(rawVmid);
    const proxmox = getProxmoxClient();
    const stacks = await proxmox.guestListComposeStacks(vmid);
    return NextResponse.json({ vmid, stacks });
  } catch (err) {
    return jsonError(err);
  }
}
