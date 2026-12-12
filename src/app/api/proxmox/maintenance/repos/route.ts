import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const proxmox = getProxmoxClient();
    const data = await proxmox.getRepositories();
    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err);
  }
}
