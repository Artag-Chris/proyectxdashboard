import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const upid = searchParams.get("upid")?.trim() || "";
    if (!upid) {
      return NextResponse.json(
        { error: "El parámetro 'upid' es requerido." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    const [status, log] = await Promise.all([
      proxmox.getTaskStatus(upid),
      proxmox.getTaskLog(upid, undefined, 200),
    ]);
    return NextResponse.json({
      status,
      log: log.map((l) => l.t).join("\n"),
    });
  } catch (err) {
    return jsonError(err);
  }
}
