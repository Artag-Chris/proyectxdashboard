import { NextResponse } from "next/server";
import { ProxmoxClient } from "./proxmox-client";
import type { GuestType } from "./proxmox-types";

export function getProxmoxClient(): ProxmoxClient {
  return ProxmoxClient.fromEnv();
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function jsonError(err: unknown, status = 500) {
  const msg = errorMessage(err);
  const resolvedStatus = msg.includes("Falta configurar Proxmox") ? 503 : status;
  return NextResponse.json({ error: msg }, { status: resolvedStatus });
}

export function parseGuestType(raw: string): GuestType {
  if (raw === "qemu" || raw === "lxc") return raw;
  throw new Error(`Tipo de guest inválido: "${raw}". Debe ser "qemu" o "lxc".`);
}

export function parseVmid(raw: string): number {
  const vmid = Number(raw);
  if (!Number.isInteger(vmid) || vmid < 1) {
    throw new Error(`VMID inválido: "${raw}".`);
  }
  return vmid;
}
