import type {
  ApplianceItem,
  ComposeStackInfo,
  DockerContainerInfo,
  GuestExecResult,
  GuestType,
  IpMapResponse,
  NodeDiskInfo,
  ProxmoxAptUpdateItem,
  ProxmoxGuestDetails,
  ProxmoxOverviewResponse,
  ProxmoxReposResponse,
  ProxmoxSnapshot,
  RrdPoint,
  RrdTimeframe,
  StorageContentItem,
} from "./proxmox-types";

async function proxmoxFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/proxmox${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // non-JSON response
  }

  if (!res.ok) {
    const errObj = data as { error?: string } | null;
    throw new Error(errObj?.error || `Error ${res.status} al consultar Proxmox`);
  }

  return data as T;
}

export const proxmoxApi = {
  getOverview: () => proxmoxFetch<ProxmoxOverviewResponse>("/overview"),

  getGuestDetails: (type: GuestType, vmid: number) =>
    proxmoxFetch<ProxmoxGuestDetails>(`/guests/${type}/${vmid}`),

  powerAction: (
    type: GuestType,
    vmid: number,
    action: string,
    forceProtected = false
  ) =>
    proxmoxFetch<{ ok: boolean; upid: string; taskStatus: Record<string, unknown> }>(
      `/guests/${type}/${vmid}/power`,
      { method: "POST", body: JSON.stringify({ action, forceProtected }) }
    ),

  updateConfig: (
    type: GuestType,
    vmid: number,
    payload: {
      cores?: number | string;
      memory?: number | string;
      balloon?: number | string;
      swap?: number | string;
      onboot?: boolean;
      description?: string;
    }
  ) =>
    proxmoxFetch<{ ok: boolean; updated: Record<string, unknown> }>(
      `/guests/${type}/${vmid}/config`,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  updateIp: (
    type: GuestType,
    vmid: number,
    payload: {
      ip: string;
      gateway?: string;
      nameserver?: string;
      netIndex?: number;
    }
  ) =>
    proxmoxFetch<{ ok: boolean; updated: Record<string, unknown>; note?: string }>(
      `/guests/${type}/${vmid}/ip`,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  listSnapshots: (type: GuestType, vmid: number) =>
    proxmoxFetch<{ vmid: number; type: GuestType; snapshots: ProxmoxSnapshot[] }>(
      `/guests/${type}/${vmid}/snapshots`
    ),

  snapshotAction: (
    type: GuestType,
    vmid: number,
    payload: {
      action: "create" | "rollback" | "delete";
      snapname: string;
      description?: string;
      vmstate?: boolean;
    }
  ) =>
    proxmoxFetch<{ ok: boolean; upid: string; taskStatus: Record<string, unknown> }>(
      `/guests/${type}/${vmid}/snapshots`,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  execCommand: (vmid: number, command: string, timeoutMs = 30_000) =>
    proxmoxFetch<GuestExecResult>(`/guests/qemu/${vmid}/exec`, {
      method: "POST",
      body: JSON.stringify({ command, timeoutMs }),
    }),

  manageService: (
    vmid: number,
    payload: {
      mode: "systemd" | "docker";
      action: "list" | "status" | "start" | "stop" | "restart" | "enable" | "disable" | "logs";
      serviceName?: string;
    }
  ) =>
    proxmoxFetch<GuestExecResult>(`/guests/qemu/${vmid}/services`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getPerformance: (vmid: number) =>
    proxmoxFetch<GuestExecResult>(`/guests/qemu/${vmid}/performance`),

  getRepos: () => proxmoxFetch<ProxmoxReposResponse>("/maintenance/repos"),

  toggleRepo: (path: string, index: number, enabled: boolean) =>
    proxmoxFetch<{ ok: boolean }>("/maintenance/repos/toggle", {
      method: "POST",
      body: JSON.stringify({ path, index, enabled }),
    }),

  runAptUpdate: () =>
    proxmoxFetch<{
      ok: boolean;
      upid: string;
      status: Record<string, unknown>;
      log: string;
    }>("/maintenance/apt-update", { method: "POST" }),

  getAptUpdates: () =>
    proxmoxFetch<ProxmoxAptUpdateItem[]>("/maintenance/updates"),

  getTaskLog: (upid: string) =>
    proxmoxFetch<{ status: Record<string, unknown>; log: string }>(
      `/tasks/log?upid=${encodeURIComponent(upid)}`
    ),

  // ==================== v2.0 ====================
  getDockerContainers: (vmid = 104, includeStats = true) =>
    proxmoxFetch<{ vmid: number; containers: DockerContainerInfo[] }>(
      `/docker/${vmid}/containers?stats=${includeStats ? "true" : "false"}`
    ),

  dockerAction: (
    vmid: number,
    containerName: string,
    action: "start" | "stop" | "restart" | "logs",
    tail = 80
  ) =>
    proxmoxFetch<GuestExecResult>(`/docker/${vmid}/action`, {
      method: "POST",
      body: JSON.stringify({ containerName, action, tail }),
    }),

  dockerPruneCache: (vmid = 104, runFstrim = true) =>
    proxmoxFetch<GuestExecResult>(`/docker/${vmid}/prune-cache`, {
      method: "POST",
      body: JSON.stringify({ runFstrim }),
    }),

  getComposeStacks: (vmid = 104) =>
    proxmoxFetch<{ vmid: number; stacks: ComposeStackInfo[] }>(
      `/compose/${vmid}/stacks`
    ),

  composeAction: (
    vmid: number,
    configFile: string,
    action: "up" | "pull_up" | "restart" | "down" | "logs"
  ) =>
    proxmoxFetch<GuestExecResult>(`/compose/${vmid}/action`, {
      method: "POST",
      body: JSON.stringify({ configFile, action }),
    }),

  getOpenPorts: (vmid = 104) =>
    proxmoxFetch<GuestExecResult>(`/ports/${vmid}`),

  getStorageContent: (
    storage = "local",
    content?: "iso" | "vztmpl" | "backup" | "images" | "rootdir"
  ) =>
    proxmoxFetch<StorageContentItem[]>(
      `/storage/${encodeURIComponent(storage)}/content${
        content ? `?content=${encodeURIComponent(content)}` : ""
      }`
    ),

  getAppliances: (q = "") =>
    proxmoxFetch<ApplianceItem[]>(
      `/appliances${q ? `?q=${encodeURIComponent(q)}` : ""}`
    ),

  createLxc: (payload: {
    hostname: string;
    ostemplate: string;
    password: string;
    cores?: number;
    memory?: number;
    swap?: number;
    diskGb?: number;
    storage?: string;
    ip?: string;
    gateway?: string;
    nameserver?: string;
    start?: boolean;
  }) =>
    proxmoxFetch<{ ok: boolean; vmid: number; upid: string }>(
      "/guests/create/lxc",
      { method: "POST", body: JSON.stringify(payload) }
    ),

  createQemuVm: (payload: {
    name: string;
    cores?: number;
    memory?: number;
    diskGb?: number;
    storage?: string;
    iso?: string;
    cloudInit?: boolean;
    ip?: string;
    gateway?: string;
    ciuser?: string;
    cipassword?: string;
    start?: boolean;
  }) =>
    proxmoxFetch<{ ok: boolean; vmid: number; upid: string }>(
      "/guests/create/qemu",
      { method: "POST", body: JSON.stringify(payload) }
    ),

  cloneGuest: (
    type: GuestType,
    vmid: number,
    payload: { name?: string; newid?: number; full?: boolean; storage?: string }
  ) =>
    proxmoxFetch<{ ok: boolean; newid: number; upid: string }>(
      `/guests/${type}/${vmid}/clone`,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  deleteGuest: (type: GuestType, vmid: number, forceProtected = false) =>
    proxmoxFetch<{ ok: boolean; upid: string }>(
      `/guests/${type}/${vmid}?forceProtected=${forceProtected ? "true" : "false"}`,
      { method: "DELETE" }
    ),

  resizeDisk: (type: GuestType, vmid: number, disk: string, size: string) =>
    proxmoxFetch<{ ok: boolean }>(`/guests/${type}/${vmid}/resize`, {
      method: "POST",
      body: JSON.stringify({ disk, size }),
    }),

  getIpMap: () => proxmoxFetch<IpMapResponse>("/ip-map"),

  getRrdMetrics: (timeframe: RrdTimeframe = "hour") =>
    proxmoxFetch<{ timeframe: RrdTimeframe; data: RrdPoint[] }>(
      `/metrics/rrd?timeframe=${timeframe}`
    ),

  getBackups: (storage = "local") =>
    proxmoxFetch<StorageContentItem[]>(
      `/backups?storage=${encodeURIComponent(storage)}`
    ),

  createBackup: (payload: {
    vmid: number;
    storage?: string;
    mode?: "snapshot" | "suspend" | "stop";
  }) =>
    proxmoxFetch<{ ok: boolean; upid: string }>("/backups", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getDisks: () => proxmoxFetch<NodeDiskInfo[]>("/disks"),
};
