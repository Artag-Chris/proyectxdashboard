import type {
  ApplianceItem,
  ComposeStackInfo,
  DockerContainerInfo,
  GuestExecResult,
  IpMapResponse,
  LxcPowerAction,
  NodeDiskInfo,
  ProxmoxAptUpdateItem,
  ProxmoxGuest,
  ProxmoxNodeStatus,
  ProxmoxReposResponse,
  ProxmoxSnapshot,
  ProxmoxStorage,
  ProxmoxTask,
  QemuPowerAction,
  RrdPoint,
  RrdTimeframe,
  StorageContentItem,
} from "./proxmox-types";

export interface ProxmoxConfig {
  url: string;
  tokenId: string;
  tokenSecret: string;
  defaultNode: string;
  protectedVmids?: number[];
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
  public readonly protectedVmids: Set<number>;

  constructor(config: ProxmoxConfig) {
    this.baseUrl = config.url.replace(/\/+$/, "");
    this.authHeader = `PVEAPIToken=${config.tokenId}=${config.tokenSecret}`;
    this.defaultNode = config.defaultNode;
    this.protectedVmids = new Set(config.protectedVmids ?? [100]);
  }

  public static fromEnv(): ProxmoxClient {
    const url = process.env.PROXMOX_URL?.trim();
    const tokenId = process.env.PROXMOX_TOKEN_ID?.trim();
    const tokenSecret = process.env.PROXMOX_TOKEN_SECRET?.trim();
    const defaultNode = process.env.PROXMOX_NODE?.trim() || "vakaloka";
    const protectedRaw = process.env.PROTECTED_VMIDS ?? "100";
    const protectedVmids = protectedRaw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);

    if (!url || !tokenId || !tokenSecret) {
      throw new Error(
        "Falta configurar Proxmox en el servidor. Define PROXMOX_URL, PROXMOX_TOKEN_ID y PROXMOX_TOKEN_SECRET en .env.local o Vercel."
      );
    }

    return new ProxmoxClient({
      url,
      tokenId,
      tokenSecret,
      defaultNode,
      protectedVmids,
    });
  }

  public isProtected(vmid: number): boolean {
    return this.protectedVmids.has(vmid);
  }

  public assertNotProtected(
    vmid: number,
    action: string,
    forceProtected = false
  ): void {
    if (this.isProtected(vmid) && !forceProtected) {
      throw new Error(
        `VM/LXC ${vmid} está protegida (PROTECTED_VMIDS) para evitar perder el acceso remoto. Envía forceProtected=true solo si estás seguro de ejecutar '${action}'.`
      );
    }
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

  async getNextVmid(): Promise<number> {
    const id = await this.request<string | number>("GET", "/cluster/nextid");
    return Number(id);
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

  listStorageContent(
    storage = "local",
    content?: "iso" | "vztmpl" | "backup" | "images" | "rootdir",
    node?: string
  ) {
    return this.request<StorageContentItem[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/storage/${encodeURIComponent(storage)}/content`,
      content ? { content } : undefined
    );
  }

  listAvailableAppliances(node?: string) {
    return this.request<ApplianceItem[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/aplinfo`
    );
  }

  downloadAppliance(template: string, storage = "local", node?: string) {
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/aplinfo`,
      { storage, template }
    );
  }

  listNodeDisks(node?: string) {
    return this.request<NodeDiskInfo[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/disks/list`
    );
  }

  getNodeRrdData(timeframe: RrdTimeframe = "hour", node?: string) {
    return this.request<RrdPoint[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/rrddata`,
      { timeframe }
    );
  }

  getGuestRrdData(
    type: "qemu" | "lxc",
    vmid: number,
    timeframe: RrdTimeframe = "hour",
    node?: string
  ) {
    return this.request<RrdPoint[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/${type}/${vmid}/rrddata`,
      { timeframe }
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

  // Fix v2: singular /apt/update
  getAptUpdates(node?: string) {
    return this.request<ProxmoxAptUpdateItem[]>(
      "GET",
      `/nodes/${this.resolveNode(node)}/apt/update`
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

  qemuPowerAction(
    vmid: number,
    action: QemuPowerAction,
    node?: string,
    forceProtected = false
  ) {
    if (["stop", "shutdown", "reset", "suspend"].includes(action)) {
      this.assertNotProtected(vmid, action, forceProtected);
    }
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/qemu/${vmid}/status/${action}`
    );
  }

  async createQemuVm(
    params: {
      vmid?: number;
      name: string;
      cores?: number;
      sockets?: number;
      memory?: number;
      diskGb?: number;
      storage?: string;
      iso?: string;
      bridge?: string;
      ostype?: string;
      cloudInit?: boolean;
      ip?: string;
      gateway?: string;
      ciuser?: string;
      cipassword?: string;
      start?: boolean;
    },
    node?: string
  ): Promise<{ vmid: number; upid: string }> {
    const n = this.resolveNode(node);
    const vmid = params.vmid ?? (await this.getNextVmid());
    const storage = params.storage || "local-lvm";
    const diskGb = params.diskGb ?? 20;
    const bridge = params.bridge || "vmbr0";

    const payload: Record<string, unknown> = {
      vmid,
      name: params.name,
      cores: params.cores ?? 2,
      sockets: params.sockets ?? 1,
      memory: params.memory ?? 2048,
      ostype: params.ostype ?? "l26",
      scsihw: "virtio-scsi-single",
      scsi0: `${storage}:${diskGb},discard=on,ssd=1`,
      net0: `virtio,bridge=${bridge}`,
      agent: "enabled=1",
      boot: "order=scsi0;ide2;net0",
    };

    if (params.iso) {
      payload.ide2 = `${params.iso},media=cdrom`;
    } else if (params.cloudInit) {
      payload.ide2 = `${storage}:cloudinit`;
    }

    if (params.ip) {
      payload.ipconfig0 =
        params.ip === "dhcp"
          ? "ip=dhcp"
          : params.gateway
            ? `ip=${params.ip},gw=${params.gateway}`
            : `ip=${params.ip}`;
    }
    if (params.ciuser) payload.ciuser = params.ciuser;
    if (params.cipassword) payload.cipassword = params.cipassword;
    if (params.start) payload.start = 1;

    const upid = await this.request<string>("POST", `/nodes/${n}/qemu`, payload);
    return { vmid, upid };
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

  lxcPowerAction(
    vmid: number,
    action: LxcPowerAction,
    node?: string,
    forceProtected = false
  ) {
    if (["stop", "shutdown"].includes(action)) {
      this.assertNotProtected(vmid, action, forceProtected);
    }
    return this.request<string>(
      "POST",
      `/nodes/${this.resolveNode(node)}/lxc/${vmid}/status/${action}`
    );
  }

  async createLxc(
    params: {
      vmid?: number;
      hostname: string;
      ostemplate: string;
      password: string;
      cores?: number;
      memory?: number;
      swap?: number;
      diskGb?: number;
      storage?: string;
      bridge?: string;
      ip?: string;
      gateway?: string;
      nameserver?: string;
      unprivileged?: boolean;
      start?: boolean;
    },
    node?: string
  ): Promise<{ vmid: number; upid: string }> {
    const n = this.resolveNode(node);
    const vmid = params.vmid ?? (await this.getNextVmid());
    const storage = params.storage || "local-lvm";
    const diskGb = params.diskGb ?? 8;
    const bridge = params.bridge || "vmbr0";
    const ip = params.ip || "dhcp";
    const netParts = [`name=eth0`, `bridge=${bridge}`, `ip=${ip}`];
    if (ip !== "dhcp" && params.gateway) netParts.push(`gw=${params.gateway}`);

    const payload: Record<string, unknown> = {
      vmid,
      hostname: params.hostname,
      ostemplate: params.ostemplate,
      password: params.password,
      cores: params.cores ?? 1,
      memory: params.memory ?? 512,
      swap: params.swap ?? 512,
      rootfs: `${storage}:${diskGb}`,
      net0: netParts.join(","),
      unprivileged: params.unprivileged === false ? 0 : 1,
      features: "nesting=1",
      start: params.start ? 1 : 0,
    };
    if (params.nameserver) payload.nameserver = params.nameserver;

    const upid = await this.request<string>("POST", `/nodes/${n}/lxc`, payload);
    return { vmid, upid };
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

  // ---------- Clone, Delete, Backup & Disk Resize ----------
  async cloneGuest(
    type: "qemu" | "lxc",
    vmid: number,
    options: {
      newid?: number;
      name?: string;
      full?: boolean;
      storage?: string;
      description?: string;
    } = {},
    node?: string
  ): Promise<{ newid: number; upid: string }> {
    const n = this.resolveNode(node);
    const newid = options.newid ?? (await this.getNextVmid());
    const payload: Record<string, unknown> = {
      newid,
      full: options.full === false ? 0 : 1,
    };
    if (options.name) {
      payload[type === "qemu" ? "name" : "hostname"] = options.name;
    }
    if (options.storage) payload.storage = options.storage;
    if (options.description) payload.description = options.description;

    const upid = await this.request<string>(
      "POST",
      `/nodes/${n}/${type}/${vmid}/clone`,
      payload
    );
    return { newid, upid };
  }

  deleteGuest(
    type: "qemu" | "lxc",
    vmid: number,
    options: { purge?: boolean; forceProtected?: boolean } = {},
    node?: string
  ) {
    this.assertNotProtected(vmid, "delete", options.forceProtected);
    const n = this.resolveNode(node);
    return this.request<string>("DELETE", `/nodes/${n}/${type}/${vmid}`, {
      purge: options.purge ? 1 : 0,
      "destroy-unreferenced-disks": 1,
    });
  }

  createBackup(
    vmid: number,
    options: {
      storage?: string;
      mode?: "snapshot" | "suspend" | "stop";
      compress?: "zstd" | "gzip" | "lzo" | "0";
      notes?: string;
    } = {},
    node?: string
  ) {
    const n = this.resolveNode(node);
    const payload: Record<string, unknown> = {
      vmid,
      storage: options.storage || "local",
      mode: options.mode || "snapshot",
      compress: options.compress || "zstd",
    };
    if (options.notes) payload["notes-template"] = options.notes;
    return this.request<string>("POST", `/nodes/${n}/vzdump`, payload);
  }

  resizeDisk(
    type: "qemu" | "lxc",
    vmid: number,
    disk: string,
    size: string,
    node?: string
  ) {
    const n = this.resolveNode(node);
    return this.request("PUT", `/nodes/${n}/${type}/${vmid}/resize`, {
      disk,
      size,
    });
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

  // ---------- Docker, Compose & Ports inside Guest VM (v2) ----------
  async guestListDockerContainers(
    vmid: number,
    includeStats = true,
    node?: string
  ): Promise<DockerContainerInfo[]> {
    const psRes = await this.agentExec(
      vmid,
      "docker ps -a --format '{{json .}}'",
      { node, timeoutMs: 20_000 }
    );
    if (psRes.exitcode !== 0) {
      throw new Error(psRes.stderr || "Docker command failed in guest VM");
    }

    const containers: DockerContainerInfo[] = [];
    for (const line of psRes.stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const raw = JSON.parse(trimmed) as Record<string, string>;
        containers.push({
          id: raw.ID || "",
          name: raw.Names || "",
          image: raw.Image || "",
          status: raw.Status || "",
          state: raw.State || "",
          ports: raw.Ports || "",
          runningFor: raw.RunningFor || "",
        });
      } catch {
        // ignore malformed line
      }
    }

    if (includeStats && containers.some((c) => c.state === "running")) {
      try {
        const statsRes = await this.agentExec(
          vmid,
          "docker stats --no-stream --format '{{json .}}'",
          { node, timeoutMs: 20_000 }
        );
        const byName = new Map<string, Record<string, string>>();
        for (const line of statsRes.stdout.split(/\r?\n/)) {
          const t = line.trim();
          if (!t) continue;
          try {
            const s = JSON.parse(t) as Record<string, string>;
            if (s.Name) byName.set(s.Name, s);
          } catch {
            // ignore
          }
        }
        for (const c of containers) {
          const s = byName.get(c.name);
          if (s) {
            c.cpuPerc = s.CPUPerc;
            c.memUsage = s.MemUsage;
            c.memPerc = s.MemPerc;
            c.netIO = s.NetIO;
          }
        }
      } catch {
        // stats optional
      }
    }

    return containers;
  }

  guestDockerAction(
    vmid: number,
    containerName: string,
    action: "start" | "stop" | "restart" | "logs",
    tail = 80,
    node?: string
  ) {
    const safe = containerName.replace(/[^a-zA-Z0-9._-]/g, "");
    if (!safe) throw new Error("Nombre de contenedor inválido");
    const cmd =
      action === "logs"
        ? `docker logs --tail ${Math.min(Math.max(tail, 10), 500)} ${safe}`
        : `docker ${action} ${safe}`;
    return this.agentExec(vmid, cmd, { node, timeoutMs: 45_000 });
  }

  guestDockerPruneBuildCache(vmid: number, runFstrim = true, node?: string) {
    const cmd = runFstrim
      ? "docker builder prune -f && fstrim -v /"
      : "docker builder prune -f";
    return this.agentExec(vmid, cmd, { node, timeoutMs: 55_000 });
  }

  async guestListComposeStacks(
    vmid: number,
    node?: string
  ): Promise<ComposeStackInfo[]> {
    const res = await this.agentExec(
      vmid,
      "docker compose ls --all --format json",
      { node, timeoutMs: 20_000 }
    );
    if (res.exitcode !== 0) return [];
    try {
      const parsed = JSON.parse(res.stdout.trim() || "[]");
      return Array.isArray(parsed) ? (parsed as ComposeStackInfo[]) : [];
    } catch {
      return [];
    }
  }

  guestComposeAction(
    vmid: number,
    configFile: string,
    action: "up" | "pull_up" | "restart" | "down" | "logs",
    node?: string
  ) {
    const safePath = configFile.replace(/['"`$;&|]/g, "");
    const dir = safePath.replace(/\/[^/]+$/, "");
    let cmd = "";
    if (action === "up") cmd = `cd '${dir}' && docker compose up -d`;
    else if (action === "pull_up")
      cmd = `cd '${dir}' && docker compose pull && docker compose up -d`;
    else if (action === "restart") cmd = `cd '${dir}' && docker compose restart`;
    else if (action === "down") cmd = `cd '${dir}' && docker compose down`;
    else if (action === "logs") cmd = `cd '${dir}' && docker compose logs --tail 80`;
    return this.agentExec(vmid, cmd, { node, timeoutMs: 55_000 });
  }

  guestListOpenPorts(vmid: number, node?: string) {
    return this.agentExec(vmid, "ss -tulpn", { node, timeoutMs: 15_000 });
  }

  // ---------- Unified Guest & IP Map Helpers ----------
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
        const vmid = Number(vm.vmid);
        return {
          ...(vm as unknown as ProxmoxGuest),
          vmid,
          type: "qemu" as const,
          ips,
          agentReady,
          protected: this.isProtected(vmid),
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
        const vmid = Number(ct.vmid);
        return {
          ...(ct as unknown as ProxmoxGuest),
          vmid,
          type: "lxc" as const,
          ips,
          agentReady: false,
          protected: this.isProtected(vmid),
        };
      })
    );

    return [...enrichedVms, ...enrichedCts].sort((a, b) => a.vmid - b.vmid);
  }

  async getIpMap(node?: string): Promise<IpMapResponse> {
    const guests = await this.getAllGuestsWithIps(node);
    const ipUsage = new Map<string, number[]>();

    const entries = guests.map((g) => {
      for (const rawIp of g.ips) {
        const clean = rawIp.split("/")[0];
        if (
          !clean ||
          clean === "dhcp" ||
          clean.startsWith("172.17.") ||
          clean.startsWith("172.18.")
        ) {
          continue;
        }
        const list = ipUsage.get(clean) || [];
        list.push(g.vmid);
        ipUsage.set(clean, list);
      }
      return {
        vmid: g.vmid,
        name: g.name || "",
        type: g.type,
        status: g.status,
        ips: g.ips,
        protected: g.protected,
      };
    });

    const conflicts: Array<{ ip: string; vmids: number[] }> = [];
    for (const [ip, vmids] of ipUsage.entries()) {
      if (vmids.length > 1) {
        conflicts.push({ ip, vmids });
      }
    }

    return { entries, conflicts };
  }
}
