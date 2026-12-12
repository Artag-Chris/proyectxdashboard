import { NextResponse } from "next/server";
import {
  getProxmoxClient,
  jsonError,
  parseGuestType,
  parseVmid,
} from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);

    const body = (await req.json()) as {
      cores?: number | string;
      memory?: number | string;
      balloon?: number | string;
      swap?: number | string;
      onboot?: boolean;
      description?: string;
    };

    const params: Record<string, unknown> = {};
    if (body.cores !== undefined && body.cores !== "") {
      params.cores = Number(body.cores);
    }
    if (body.memory !== undefined && body.memory !== "") {
      params.memory = Number(body.memory);
    }
    if (body.onboot !== undefined) {
      params.onboot = body.onboot ? 1 : 0;
    }
    if (body.description !== undefined) {
      params.description = body.description;
    }

    const proxmox = getProxmoxClient();

    if (type === "qemu") {
      if (body.balloon !== undefined && body.balloon !== "") {
        params.balloon = Number(body.balloon);
      }
      const result = await proxmox.updateQemuConfig(vmid, params);
      return NextResponse.json({ ok: true, updated: params, result });
    } else {
      if (body.swap !== undefined && body.swap !== "") {
        params.swap = Number(body.swap);
      }
      const result = await proxmox.updateLxcConfig(vmid, params);
      return NextResponse.json({ ok: true, updated: params, result });
    }
  } catch (err) {
    return jsonError(err);
  }
}
