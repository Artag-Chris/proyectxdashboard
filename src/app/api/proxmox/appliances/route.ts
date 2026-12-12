import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim().toLowerCase();

    const proxmox = getProxmoxClient();
    let items = await proxmox.listAvailableAppliances();
    if (q) {
      items = items.filter((i) =>
        String(i.template || "").toLowerCase().includes(q)
      );
    }
    return NextResponse.json(items.slice(0, 60));
  } catch (err) {
    return jsonError(err);
  }
}
