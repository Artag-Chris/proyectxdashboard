import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError, parseVmid } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Mode = "systemd" | "docker";
type Action = "list" | "status" | "start" | "stop" | "restart" | "enable" | "disable" | "logs";

export async function POST(
  req: Request,
  context: { params: Promise<{ vmid: string }> }
) {
  try {
    const { vmid: rawVmid } = await context.params;
    const vmid = parseVmid(rawVmid);
    const body = (await req.json()) as {
      mode?: Mode;
      action?: Action;
      serviceName?: string;
    };

    const mode: Mode = body.mode === "docker" ? "docker" : "systemd";
    const action = body.action;
    const serviceName = body.serviceName?.trim();

    if (!action) {
      return NextResponse.json(
        { error: "El campo 'action' es requerido." },
        { status: 400 }
      );
    }

    let cmd = "";
    if (mode === "systemd") {
      if (action === "list") {
        cmd =
          "systemctl list-units --type=service --state=running,failed --no-pager --no-legend | head -n 60";
      } else {
        if (!serviceName) {
          return NextResponse.json(
            { error: "El campo 'serviceName' es requerido." },
            { status: 400 }
          );
        }
        const safe = serviceName.replace(/[^a-zA-Z0-9._@-]/g, "");
        if (!safe) {
          return NextResponse.json(
            { error: "Nombre de servicio inválido." },
            { status: 400 }
          );
        }
        if (action === "logs") {
          cmd = `journalctl -u ${safe} -n 50 --no-pager`;
        } else if (action === "status") {
          cmd = `systemctl status ${safe} --no-pager`;
        } else if (["start", "stop", "restart", "enable", "disable"].includes(action)) {
          cmd = `systemctl ${action} ${safe} && systemctl is-active ${safe}`;
        } else {
          return NextResponse.json(
            { error: `Acción '${action}' no válida para systemd.` },
            { status: 400 }
          );
        }
      }
    } else {
      if (action === "list") {
        cmd =
          "docker ps -a --format 'table {{.ID}}\t{{.Names}}\t{{.Status}}\t{{.Ports}}'";
      } else {
        if (!serviceName) {
          return NextResponse.json(
            { error: "El campo 'serviceName' (contenedor) es requerido." },
            { status: 400 }
          );
        }
        const safe = serviceName.replace(/[^a-zA-Z0-9._-]/g, "");
        if (!safe) {
          return NextResponse.json(
            { error: "Nombre de contenedor inválido." },
            { status: 400 }
          );
        }
        if (action === "logs") {
          cmd = `docker logs --tail 60 ${safe}`;
        } else if (action === "status") {
          cmd = `docker inspect --format '{{.Name}} | State={{.State.Status}} | Restarts={{.RestartCount}}' ${safe}`;
        } else if (["start", "stop", "restart"].includes(action)) {
          cmd = `docker ${action} ${safe}`;
        } else {
          return NextResponse.json(
            { error: `Acción '${action}' no aplica a Docker.` },
            { status: 400 }
          );
        }
      }
    }

    const proxmox = getProxmoxClient();
    const result = await proxmox.agentExec(vmid, cmd, { timeoutMs: 30_000 });
    return NextResponse.json({ vmid, mode, action, serviceName, ...result });
  } catch (err) {
    return jsonError(err);
  }
}
