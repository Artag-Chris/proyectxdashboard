import type {
  GuestExecResult,
  GuestType,
  ProxmoxAptUpdateItem,
  ProxmoxGuestDetails,
  ProxmoxOverviewResponse,
  ProxmoxReposResponse,
  ProxmoxSnapshot,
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

  powerAction: (type: GuestType, vmid: number, action: string) =>
    proxmoxFetch<{ ok: boolean; upid: string; taskStatus: Record<string, unknown> }>(
      `/guests/${type}/${vmid}/power`,
      { method: "POST", body: JSON.stringify({ action }) }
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
};
