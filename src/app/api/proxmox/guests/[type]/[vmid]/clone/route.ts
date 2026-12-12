import { NextResponse } from "next/server";
import {
  getProxmoxClient,
  jsonError,
  parseGuestType,
  parseVmid,
} from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);
    const body = (await req.json()) as {
      newid?: number;
      name?: string;
      full?: boolean;
      storage?: string;
      description?: string;
    };

    const proxmox = getProxmoxClient();
    const result = await proxmox.cloneGuest(type, vmid, {
      newid: body.newid ? Number(body.newid) : undefined,
      name: body.name?.trim() || undefined,
      full: body.full !== false,
      storage: body.storage?.trim() || undefined,
      description: body.description?.trim() || undefined,
    });
    const status = await proxmox.waitForTask(result.upid, undefined, 50_000);
    return NextResponse.json({ ok: true, ...result, status });
  } catch (err) {
    return jsonError(err);
  }
}
