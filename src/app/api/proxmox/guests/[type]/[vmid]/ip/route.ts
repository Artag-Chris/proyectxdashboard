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
      ip?: string;
      gateway?: string;
      nameserver?: string;
      netIndex?: number;
    };

    const ip = body.ip?.trim();
    if (!ip) {
      return NextResponse.json(
        { error: "Ingresa una IP en formato CIDR (ej. 192.168.80.50/24) o 'dhcp'." },
        { status: 400 }
      );
    }

    const gateway = body.gateway?.trim();
    const nameserver = body.nameserver?.trim();
    const netIndex = Number.isInteger(body.netIndex) ? Number(body.netIndex) : 0;
    const proxmox = getProxmoxClient();

    if (type === "lxc") {
      const cfg = await proxmox.getLxcConfig(vmid);
      const key = `net${netIndex}`;
      const existing = String(cfg[key] || "name=eth0,bridge=vmbr0");
      const parts = existing
        .split(",")
        .filter((p) => !p.startsWith("ip=") && !p.startsWith("gw="));
      parts.push(`ip=${ip}`);
      if (ip !== "dhcp" && gateway) parts.push(`gw=${gateway}`);
      const params: Record<string, unknown> = { [key]: parts.join(",") };
      if (nameserver) params.nameserver = nameserver;
      await proxmox.updateLxcConfig(vmid, params);
      return NextResponse.json({ ok: true, updated: params });
    } else {
      const key = `ipconfig${netIndex}`;
      const value =
        ip === "dhcp"
          ? "ip=dhcp"
          : gateway
            ? `ip=${ip},gw=${gateway}`
            : `ip=${ip}`;
      const params: Record<string, unknown> = { [key]: value };
      if (nameserver) params.nameserver = nameserver;
      await proxmox.updateQemuConfig(vmid, params);
      return NextResponse.json({
        ok: true,
        updated: params,
        note: "Cloud-Init actualizado. Reinicia la VM o aplica con netplan desde la consola para efecto inmediato.",
      });
    }
  } catch (err) {
    return jsonError(err);
  }
}
