import type {
  GuestExecResult,
  LxcPowerAction,
  ProxmoxAptUpdateItem,
  ProxmoxGuest,
  ProxmoxNodeStatus,
  ProxmoxReposResponse,
  ProxmoxSnapshot,
  ProxmoxStorage,
  ProxmoxTask,
  QemuPowerAction,
} from "./proxmox-types";

export interface ProxmoxConfig {
  url: string;
  tokenId: string;
  tokenSecret: string;
  defaultNode: string;
}

export interface ProxmoxResponse<T = unknown> {
  data: T;
  errors?: Record<string, string>;
  message?: string;
}

export class ProxmoxClient {
  private readonly baseUrl: string;
  private readonly authHeader: string;
  public readonly defaultNode: string;

  constructor(config: ProxmoxConfig) {
    this.baseUrl = config.url.replace(/\/+$/, "");
    this.authHeader = `PVEAPIToken=${config.tokenId}=${config.tokenSecret}`;
    this.defaultNode = config.defaultNode;
  }

  public static fromEnv(): ProxmoxClient {
    const url = process.env.PROXMOX_URL?.trim();
    const tokenId = process.env.PROXMOX_TOKEN_ID?.trim();
    const tokenSecret = process.env.PROXMOX_TOKEN_SECRET?.trim();
    const defaultNode = process.env.PROXMOX_NODE?.trim() || "vakaloka";

    if (!url || !tokenId || !tokenSecret) {
      throw new Error(
        "Falta configurar Proxmox en el servidor. Define PROXMOX_URL, PROXMOX_TOKEN_ID y PROXMOX_TOKEN_SECRET en .env.local o Vercel."
      );
    }

    return new ProxmoxClient({ url, tokenId, tokenSecret, defaultNode });
  }

  private resolveNode(node?: string): string {
    return node || this.defaultNode;
  }

  public async request<T = unknown>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    params?: Record<string, unknown>
  ): Promise<T> {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    let fullUrl = `${this.baseUrl}/api2/json${cleanPath}`;

    const headers: Record<string, string> = {
      Authorization: this.authHeader,
      Accept: "application/json",
    };

    let body: string | undefined;

    if (params && Object.keys(params).length > 0) {
      if (method === "GET" || method === "DELETE") {
        const searchParams = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) {
            searchParams.append(k, String(v));
          }
        }
        const qs = searchParams.toString();
        if (qs) {
          fullUrl += (fullUrl.includes("?") ? "&" : "?") + qs;
        }
      } else {
        headers["Content-Type"] = "application/json";
        const filtered: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null) {
            filtered[k] = v;
          }
        }
        body = JSON.stringify(filtered);
      }
    }

    const response = await fetch(fullUrl, {
      method,
      headers,
      body,
      cache: "no-store",
    });

    const text = await response.text();
    let parsed: ProxmoxResponse<T> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as ProxmoxResponse<T>) : null;
    } catch {
      // Non-JSON response
    }

    if (!response.ok) {
      const detail =
        parsed?.message ||
        (parsed?.errors ? JSON.stringify(parsed.errors) : "") ||
        text ||
        response.statusText;
      throw new Error(
        `Proxmox API ${method} ${cleanPath} failed (${response.status}): ${detail}`
      );
    }

    return parsed ? parsed.data : (undefined as T);
  }

  // ---------- Cluster & Node ----------
  getVersion() {
    return this.request<Record<string, unknown>>("GET", "/version");
  }

  getClusterResources(type?: "vm" | "storage" | "node" | "sdn") {
    return this.request<Array<Record<string, unknown>>>(
      "GET",
      "/cluster/resources",
      type ? { type } : undefined
    );
  }

  getNodeStatus(node?: string) {
    return this.request<ProxmoxNodeStatus>(
      "GET",
      `/nodes/${this.resolveNode(node)}/status`
    );
  }

  getNodeStorage(node?: string) {
    return this.request<ProxmoxStorage[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/storage`
    );
  }

  getTasks(node?: string, limit = 20) {
    return this.request<ProxmoxTask[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/tasks`,
      { limit }
    );
  }

  getTaskStatus(upid: string, node?: string) {
    return this.request<Record<string, unknown>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/tasks/${encodeURIComponent(upid)}/status`
    );
  }

  getTaskLog(upid: string, node?: string, limit = 200) {
    return this.request<Array<{ n: number; t: string }>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/tasks/${encodeURIComponent(upid)}/log`,
      { limit }
    );
  }

  async waitForTask(upid: string, node?: string, timeoutMs = 45_000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const status = await this.getTaskStatus(upid, node);
      if (status.status === "stopped") return status;
      await new Promise((r) => setTimeout(r, 1500));
    }
    return { status: "running", timedOut: true, upid };
  }

  // ---------- APT & Maintenance ----------
  getRepositories(node?: string) {
    return this.request<ProxmoxReposResponse>(
      "GET",
      `/nodes/${this.resolveNode(node)}/apt/repositories`
    );
  }

  setRepositoryEnabled(
    path: string,
    index: number,
    enabled: boolean,
    node?: string
  ) {
    return this.request(
      "POST",
      `/nodes/${this.resolveNode(node)}/apt/repositories`,
      { path, index, enabled: enabled ? 1 : 0 }
    );
  }

  addStandardRepository(handle: string, node?: string) {
    return this.request(
      "PUT",
      `/nodes/${this.resolveNode(node)}/apt/repositories`,
      { handle }
    );
  }

  runAptUpdate(node?: string) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/apt/update`
    );
  }

  getAptUpdates(node?: string) {
    return this.request<ProxmoxAptUpdateItem[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/apt/updates`
    );
  }

  // ---------- QEMU VMs ----------
  listQemuVms(node?: string) {
    return this.request<Array<Record<string, unknown>>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/qemu`
    );
  }

  getQemuStatus(vmid: number, node?: string) {
    return this.request<Record<string, unknown>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/status/current`
    );
  }

  getQemuConfig(vmid: number, node?: string) {
    return this.request<Record<string, unknown>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/config`
    );
  }

  updateQemuConfig(
    vmid: number,
    params: Record<string, unknown>,
    node?: string
  ) {
    return this.request(
      "POST",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/config`,
      params
    );
  }

  qemuPowerAction(vmid: number, action: QemuPowerAction, node?: string) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/status/${action}`
    );
  }

  listQemuSnapshots(vmid: number, node?: string) {
    return this.request<ProxmoxSnapshot[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/snapshot`
    );
  }

  createQemuSnapshot(
    vmid: number,
    snapname: string,
    description?: string,
    vmstate = false,
    node?: string
  ) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/snapshot`,
      { snapname, description, vmstate: vmstate ? 1 : 0 }
    );
  }

  rollbackQemuSnapshot(vmid: number, snapname: string, node?: string) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/snapshot/${encodeURIComponent(snapname)}/rollback`
    );
  }

  deleteQemuSnapshot(vmid: number, snapname: string, node?: string) {
    return this.request<string>(
      "DELETE",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/snapshot/${encodeURIComponent(snapname)}`
    );
  }

  // ---------- LXC Containers ----------
  listLxc(node?: string) {
    return this.request<Array<Record<string, unknown>>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/lxc`
    );
  }

  getLxcStatus(vmid: number, node?: string) {
    return this.request<Record<string, unknown>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/status/current`
    );
  }

  getLxcConfig(vmid: number, node?: string) {
    return this.request<Record<string, unknown>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/config`
    );
  }

  updateLxcConfig(
    vmid: number,
    params: Record<string, unknown>,
    node?: string
  ) {
    return this.request(
      "PUT",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/config`,
      params
    );
  }

  lxcPowerAction(vmid: number, action: LxcPowerAction, node?: string) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/status/${action}`
    );
  }

  listLxcSnapshots(vmid: number, node?: string) {
    return this.request<ProxmoxSnapshot[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/snapshot`
    );
  }

  createLxcSnapshot(
    vmid: number,
    snapname: string,
    description?: string,
    node?: string
  ) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/snapshot`,
      { snapname, description }
    );
  }

  rollbackLxcSnapshot(vmid: number, snapname: string, node?: string) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/snapshot/${encodeURIComponent(snapname)}/rollback`
    );
  }

  deleteLxcSnapshot(vmid: number, snapname: string, node?: string) {
    return this.request<string>(
      "DELETE",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/snapshot/${encodeURIComponent(snapname)}`
    );
  }

  // ---------- QEMU Guest Agent (Remote execution without SSH) ----------
  agentPing(vmid: number, node?: string) {
    return this.request<Record<string, unknown>>(
      "POST",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/agent/ping`
    );
  }

  agentGetNetworkInterfaces(vmid: number, node?: string) {
    return this.request<Record<string, unknown>>(
      "GET",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/agent/network-get-interfaces`
    );
  }

  async agentExec(
    vmid: number,
    command: string | string[],
    options?: { node?: string; inputData?: string; timeoutMs?: number }
  ): Promise<GuestExecResult> {
    const n = this.resolveNode(options?.node);
    const timeoutMs = Math.min(Math.max(options?.timeoutMs ?? 30_000, 1000), 120_000);
    const cmdArray = Array.isArray(command)
      ? command
      : ["/bin/bash", "-lc", command];

    const payload: Record<string, unknown> = { command: cmdArray };
    if (options?.inputData !== undefined) payload["input-data"] = options.inputData;

    const { pid } = await this.request<{ pid: number }>(
      "POST",
      `/nodes/${n}/qemu/${vmid}/agent/exec`,
      payload
    );

    const startTime = Date.now();
    while (Date.now() - startTime < timeoutMs) {
      const status = await this.request<{
        exited: number;
        exitcode?: number;
        "out-data"?: string;
        "err-data"?: string;
      }>("GET", `/nodes/${n}/qemu/${vmid}/agent/exec-status`, { pid });

      if (status.exited === 1) {
        return {
          pid,
          exited: 1,
          exitcode: status.exitcode ?? 0,
          stdout: status["out-data"] ?? "",
          stderr: status["err-data"] ?? "",
        };
      }
      await new Promise((r) => setTimeout(r, 400));
    }

    return {
      pid,
      exited: 0,
      stdout: "",
      stderr: `Command timed out after ${timeoutMs}ms (pid ${pid})`,
      timedOut: true,
    };
  }

  agentFileRead(vmid: number, file: string, node?: string) {
    return this.request<{ content: string; truncated?: boolean }>(
      "GET",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/agent/file-read`,
      { file }
    );
  }

  agentFileWrite(vmid: number, file: string, content: string, node?: string) {
    return this.request(
      "POST",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/agent/file-write`,
      { file, content }
    );
  }

  // ---------- Unified Guest Helper ----------
  async getAllGuestsWithIps(node?: string): Promise<ProxmoxGuest[]> {
    const n = this.resolveNode(node);
    const [vms, cts] = await Promise.all([this.listQemuVms(n), this.listLxc(n)]);

    const enrichedVms = await Promise.all(
      vms.map(async (vm) => {
        const ips: string[] = [];
        let agentReady = false;
        if (vm.status === "running") {
          try {
            const net = (await this.agentGetNetworkInterfaces(
              Number(vm.vmid),
              n
            )) as {
              result?: Array<{
                name?: string;
                "ip-addresses"?: Array<{
                  "ip-address": string;
                  "ip-address-type": string;
                }>;
              }>;
            };
            agentReady = true;
            for (const iface of net?.result ?? []) {
              if (iface.name === "lo") continue;
              for (const addr of iface["ip-addresses"] ?? []) {
                if (addr["ip-address-type"] === "ipv4") {
                  ips.push(addr["ip-address"]);
                }
              }
            }
          } catch {
            agentReady = false;
          }
        }
        return {
          ...(vm as unknown as ProxmoxGuest),
          vmid: Number(vm.vmid),
          type: "qemu" as const,
          ips,
          agentReady,
        };
      })
    );

    const enrichedCts = await Promise.all(
      cts.map(async (ct) => {
        const ips: string[] = [];
        try {
          const cfg = await this.getLxcConfig(Number(ct.vmid), n);
          const match = String(cfg.net0 || "").match(/ip=([^,]+)/);
          if (match) ips.push(match[1]);
        } catch {
          // ignore
        }
        return {
          ...(ct as unknown as ProxmoxGuest),
          vmid: Number(ct.vmid),
          type: "lxc" as const,
          ips,
          agentReady: false,
        };
      })
    );

    return [...enrichedVms, ...enrichedCts].sort((a, b) => a.vmid - b.vmid);
  }
}
