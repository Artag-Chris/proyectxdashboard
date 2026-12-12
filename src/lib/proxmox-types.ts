export type GuestType = "qemu" | "lxc";

export type QemuPowerAction =
  | "start"
  | "stop"
  | "shutdown"
  | "reboot"
  | "reset"
  | "suspend"
  | "resume";

export type LxcPowerAction = "start" | "stop" | "shutdown" | "reboot";

export interface ProxmoxNodeStatus {
  cpu?: number;
  uptime?: number;
  pveversion?: string;
  kversion?: string;
  loadavg?: string[];
  cpuinfo?: {
    cpus?: number;
    cores?: number;
    sockets?: number;
    model?: string;
  };
  memory?: {
    used: number;
    total: number;
    free: number;
  };
  swap?: {
    used: number;
    total: number;
    free: number;
  };
  rootfs?: {
    used: number;
    total: number;
    avail: number;
  };
}

export interface ProxmoxStorage {
  storage: string;
  type: string;
  active?: number;
  enabled?: number;
  used?: number;
  total?: number;
  avail?: number;
  used_fraction?: number;
  content?: string;
}

export interface ProxmoxGuest {
  vmid: number;
  name?: string;
  type: GuestType;
  status: string;
  cpu?: number;
  cpus?: number;
  mem?: number;
  maxmem?: number;
  disk?: number;
  maxdisk?: number;
  uptime?: number;
  ips: string[];
  agentReady: boolean;
}

export interface ProxmoxTask {
  upid: string;
  node?: string;
  type: string;
  id?: string;
  user: string;
  starttime: number;
  endtime?: number;
  status?: string;
}

export interface ProxmoxOverviewResponse {
  node: string;
  nodeStatus: ProxmoxNodeStatus;
  storage: ProxmoxStorage[];
  guests: ProxmoxGuest[];
  tasks: ProxmoxTask[];
}

export interface ProxmoxSnapshot {
  name: string;
  description?: string;
  snaptime?: number;
  parent?: string;
  vmstate?: number;
}

export interface ProxmoxGuestDetails {
  vmid: number;
  type: GuestType;
  status: Record<string, unknown>;
  config: Record<string, unknown>;
  snapshots: ProxmoxSnapshot[];
  networkInterfaces?: unknown;
}

export interface GuestExecResult {
  pid: number;
  exited: number;
  exitcode?: number;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
}

export interface ProxmoxAptRepository {
  Enabled: boolean;
  Types?: string[];
  URIs?: string[];
  Suites?: string[];
  Components?: string[];
  Comment?: string;
}

export interface ProxmoxAptFile {
  path: string;
  "file-type"?: string;
  repositories?: ProxmoxAptRepository[];
}

export interface ProxmoxReposResponse {
  files?: ProxmoxAptFile[];
  errors?: Array<{ path: string; error: string }>;
  infos?: Array<{ kind: string; message: string; path: string; index?: number }>;
  "standard-repos"?: Array<{ handle: string; name: string; status?: number }>;
}

export interface ProxmoxAptUpdateItem {
  Package: string;
  Title?: string;
  OldVersion?: string;
  Version: string;
  Origin?: string;
  Description?: string;
}
