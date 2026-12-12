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

export type RrdTimeframe = "hour" | "day" | "week" | "month" | "year";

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
  protected: boolean;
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
  protectedVmids: number[];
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
  protected: boolean;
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

// ==================== v2.0 Types ====================

export interface DockerContainerInfo {
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  ports: string;
  runningFor?: string;
  cpuPerc?: string;
  memUsage?: string;
  memPerc?: string;
  netIO?: string;
}

export interface ComposeStackInfo {
  Name: string;
  Status: string;
  ConfigFiles: string;
}

export interface StorageContentItem {
  volid: string;
  content: string;
  format?: string;
  size?: number;
  ctime?: number;
  vmid?: number;
  notes?: string;
}

export interface ApplianceItem {
  template: string;
  os?: string;
  version?: string;
  section?: string;
  headline?: string;
}

export interface IpMapEntry {
  vmid: number;
  name: string;
  type: string;
  status: string;
  ips: string[];
  protected: boolean;
}

export interface IpMapResponse {
  entries: IpMapEntry[];
  conflicts: Array<{ ip: string; vmids: number[] }>;
}

export interface RrdPoint {
  time: number;
  cpu?: number;
  maxcpu?: number;
  memused?: number;
  memtotal?: number;
  netin?: number;
  netout?: number;
  loadavg?: number;
}

export interface NodeDiskInfo {
  devpath: string;
  model?: string;
  serial?: string;
  size?: number;
  type?: string;
  health?: string;
  used?: string;
  vendor?: string;
  wearout?: number | string;
}
