import { NextResponse } from "next/server";
import {
  getProxmoxClient,
  jsonError,
  parseGuestType,
  parseVmid,
} from "@/lib/proxmox-server";
import type { LxcPowerAction, QemuPowerAction } from "@/lib/proxmox-types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const QEMU_ACTIONS = new Set<QemuPowerAction>([
  "start",
  "stop",
  "shutdown",
  "reboot",
  "reset",
  "suspend",
  "resume",
]);

const LXC_ACTIONS = new Set<LxcPowerAction>([
  "start",
  "stop",
  "shutdown",
  "reboot",
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ type: string; vmid: string }> }
) {
  try {
    const { type: rawType, vmid: rawVmid } = await context.params;
    const type = parseGuestType(rawType);
    const vmid = parseVmid(rawVmid);
    const body = (await req.json()) as {
      action?: string;
      waitForCompletion?: boolean;
      forceProtected?: boolean;
    };

    const action = body.action?.trim();
    if (!action) {
      return NextResponse.json(
        { error: "El campo 'action' es requerido." },
        { status: 400 }
      );
    }

    const forceProtected = Boolean(body.forceProtected);
    const proxmox = getProxmoxClient();
    let upid: string;

    if (type === "qemu") {
      if (!QEMU_ACTIONS.has(action as QemuPowerAction)) {
        return NextResponse.json(
          { error: `Acción '${action}' no válida para QEMU.` },
          { status: 400 }
        );
      }
      upid = await proxmox.qemuPowerAction(
        vmid,
        action as QemuPowerAction,
        undefined,
        forceProtected
      );
    } else {
      if (!LXC_ACTIONS.has(action as LxcPowerAction)) {
        return NextResponse.json(
          { error: `Acción '${action}' no soportada en contenedores LXC.` },
          { status: 400 }
        );
      }
      upid = await proxmox.lxcPowerAction(
        vmid,
        action as LxcPowerAction,
        undefined,
        forceProtected
      );
    }

    const wait = body.waitForCompletion !== false;
    const taskStatus = wait
      ? await proxmox.waitForTask(upid, undefined, 45_000)
      : { status: "running", upid };

    return NextResponse.json({ ok: true, upid, taskStatus });
  } catch (err) {
    return jsonError(err);
  }
}
