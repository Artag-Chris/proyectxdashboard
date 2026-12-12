import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  try {
    const proxmox = getProxmoxClient();
    const upid = await proxmox.runAptUpdate();
    const status = await proxmox.waitForTask(upid, undefined, 50_000);
    const log = await proxmox.getTaskLog(upid, undefined, 150);
    return NextResponse.json({
      ok: true,
      upid,
      status,
      log: log.map((l) => l.t).join("\n"),
    });
  } catch (err) {
    return jsonError(err);
  }
}
