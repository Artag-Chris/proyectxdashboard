import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      path?: string;
      index?: number;
      enabled?: boolean;
    };

    if (!body.path || body.index === undefined || body.enabled === undefined) {
      return NextResponse.json(
        { error: "Los campos 'path', 'index' y 'enabled' son requeridos." },
        { status: 400 }
      );
    }

    const proxmox = getProxmoxClient();
    await proxmox.setRepositoryEnabled(
      body.path,
      Number(body.index),
      Boolean(body.enabled)
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
