import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError, parseVmid } from "@/lib/proxmox-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _req: Request,
  context: { params: Promise<{ vmid: string }> }
) {
  try {
    const { vmid: rawVmid } = await context.params;
    const vmid = parseVmid(rawVmid);
    const cmd = [
      "echo '=== UPTIME & LOAD ===' && uptime",
      "echo '=== MEMORY ===' && free -h",
      "echo '=== DISK ===' && df -h --total -x tmpfs -x devtmpfs",
      "echo '=== TOP 10 RAM PROCESSES ===' && ps aux --sort=-%mem | head -n 11",
      "echo '=== TOP 10 CPU PROCESSES ===' && ps aux --sort=-%cpu | head -n 11",
      "echo '=== FAILED SYSTEMD UNITS ===' && systemctl --failed --no-pager",
      "echo '=== DOCKER ===' && (command -v docker >/dev/null && docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}' || echo 'Docker no instalado')",
    ].join(" ; ");

    const proxmox = getProxmoxClient();
    const result = await proxmox.agentExec(vmid, cmd, { timeoutMs: 30_000 });
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
