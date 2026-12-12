"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Loading } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type {
  DockerContainerInfo,
  ProxmoxGuest,
  ProxmoxOverviewResponse,
  ProxmoxTask,
} from "@/lib/proxmox-types";
import { GuestConfigModal } from "@/components/proxmox/GuestConfigModal";
import { GuestConsoleModal } from "@/components/proxmox/GuestConsoleModal";
import { GuestSnapshotsModal } from "@/components/proxmox/GuestSnapshotsModal";
import { CreateGuestModal } from "@/components/proxmox/CreateGuestModal";
import { DockerTab } from "@/components/proxmox/DockerTab";
import { IpMapAndMetricsTab } from "@/components/proxmox/IpMapAndMetricsTab";
import { BackupsAndDisksTab } from "@/components/proxmox/BackupsAndDisksTab";
import { MaintenanceTab } from "@/components/proxmox/MaintenanceTab";
import { CommandPalette } from "@/components/proxmox/CommandPalette";

type TabId =
  | "guests"
  | "docker"
  | "network"
  | "backups"
  | "maintenance"
  | "tasks";

function fmtBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(2)} ${units[i]}`;
}

function fmtUptime(sec?: number): string {
  if (!sec || sec <= 0) return "-";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
}

function barColor(pct: number): string {
  if (pct >= 85) return "bg-red-500";
  if (pct >= 65) return "bg-amber-500";
  return "bg-emerald-500";
}

export default function ProxmoxPage() {
  const [data, setData] = useState<ProxmoxOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("guests");
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [busyGuestKey, setBusyGuestKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(
    null
  );

  const [configGuest, setConfigGuest] = useState<ProxmoxGuest | null>(null);
  const [consoleGuest, setConsoleGuest] = useState<ProxmoxGuest | null>(null);
  const [snapshotGuest, setSnapshotGuest] = useState<ProxmoxGuest | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [cachedContainers, setCachedContainers] = useState<DockerContainerInfo[]>(
    []
  );

  const [taskLogModal, setTaskLogModal] = useState<{
    task: ProxmoxTask;
    loading: boolean;
    log: string;
  } | null>(null);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const overview = await proxmoxApi.getOverview();
      setData(overview);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    proxmoxApi
      .getOverview()
      .then((overview) => {
        if (!cancelled) {
          setData(overview);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      loadOverview(true);
    }, 10_000);
    return () => clearInterval(id);
  }, [autoRefresh, loadOverview]);

  const handlePowerAction = async (guest: ProxmoxGuest, action: string) => {
    if (guest.protected && (action === "shutdown" || action === "stop")) {
      showToast(
        `🔒 ${guest.type.toUpperCase()} ${guest.vmid} está protegida (PROTECTED_VMIDS) para evitar cortar el acceso remoto.`,
        true
      );
      return;
    }

    if (action === "shutdown" || action === "stop") {
      const ok = window.confirm(
        `¿Seguro que deseas apagar ${guest.type.toUpperCase()} ${guest.vmid} (${guest.name || "sin-nombre"})?`
      );
      if (!ok) return;
    }

    const key = `${guest.type}-${guest.vmid}`;
    setBusyGuestKey(key);
    showToast(`Ejecutando "${action}" en ${guest.type.toUpperCase()} ${guest.vmid}...`);
    try {
      await proxmoxApi.powerAction(guest.type, guest.vmid, action);
      showToast(`Acción "${action}" completada en ${guest.vmid}.`);
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyGuestKey(null);
    }
  };

  const handleCloneGuest = async (guest: ProxmoxGuest) => {
    const newName = window.prompt(
      `Nombre para el clon de ${guest.type.toUpperCase()} ${guest.vmid} (${guest.name || "guest"}):`,
      `${guest.name || "guest"}-clone`
    );
    if (!newName?.trim()) return;

    const key = `${guest.type}-${guest.vmid}`;
    setBusyGuestKey(key);
    showToast(`Clonando ${guest.vmid} como "${newName.trim()}"...`);
    try {
      const res = await proxmoxApi.cloneGuest(guest.type, guest.vmid, {
        name: newName.trim(),
        full: true,
      });
      showToast(`Clon creado con VMID ${res.newid} (${newName.trim()}).`);
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyGuestKey(null);
    }
  };

  const handleDeleteGuest = async (guest: ProxmoxGuest) => {
    if (guest.protected) {
      showToast(`🔒 ${guest.vmid} está protegida y no puede eliminarse.`, true);
      return;
    }
    const ok = window.confirm(
      `⚠️ ¿ELIMINAR permanentemente ${guest.type.toUpperCase()} ${guest.vmid} (${guest.name || "sin-nombre"}) y sus discos? Esta acción no se puede deshacer.`
    );
    if (!ok) return;

    const key = `${guest.type}-${guest.vmid}`;
    setBusyGuestKey(key);
    try {
      await proxmoxApi.deleteGuest(guest.type, guest.vmid, false);
      showToast(`${guest.type.toUpperCase()} ${guest.vmid} eliminado.`);
      await loadOverview(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyGuestKey(null);
    }
  };

  const openTaskLog = async (task: ProxmoxTask) => {
    setTaskLogModal({ task, loading: true, log: "Cargando log de la tarea..." });
    try {
      const res = await proxmoxApi.getTaskLog(task.upid);
      setTaskLogModal({
        task,
        loading: false,
        log: res.log || "(sin salida)",
      });
    } catch (err) {
      setTaskLogModal({
        task,
        loading: false,
        log: `Error al cargar log: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const dockerVmId =
    data?.guests.find((g) => g.type === "qemu" && g.status === "running")?.vmid ??
    104;

  const st = data?.nodeStatus;
  const cpuPct = (st?.cpu ?? 0) * 100;
  const memPct = st?.memory?.total ? (st.memory.used / st.memory.total) * 100 : 0;
  const swapPct = st?.swap?.total ? (st.swap.used / st.swap.total) * 100 : 0;
  const rootPct = st?.rootfs?.total ? (st.rootfs.used / st.rootfs.total) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                error ? "bg-red-500" : data ? "bg-emerald-500" : "bg-amber-400"
              }`}
            />
            <h1 className="text-lg font-semibold text-zinc-900">
              Proxmox Control Center
            </h1>
            {data?.node && <Badge tone="blue">{data.node}</Badge>}
            <Badge tone="zinc">v2.0</Badge>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {st
              ? `PVE ${st.pveversion?.split("/")[1] || ""} · Uptime ${fmtUptime(st.uptime)} · ${
                  st.cpuinfo?.model || ""
                }`
              : "Administración de nodo, VMs, LXC, Docker, Mapa de IPs, RRD, Backups y APT."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setPaletteOpen(true)}>
            ⌘K Buscar
          </Button>
          <Button onClick={() => setCreateOpen(true)}>+ Crear VM / LXC</Button>
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-600">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-emerald-600"
            />
            Auto (10s)
          </label>
          <Button variant="secondary" onClick={() => loadOverview()} disabled={loading}>
            {loading ? "Actualizando..." : "↻ Actualizar"}
          </Button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            toast.isError
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {toast.text}
        </div>
      )}

      <ErrorBox message={error} />

      {loading && !data && <Loading />}

      {data && (
        <>
          {/* KPIs del nodo */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                CPU ({st?.cpuinfo?.cpus ?? "?"} hilos)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-zinc-900">
                {cpuPct.toFixed(1)}%
              </p>
              <p className="mt-0.5 truncate text-xs text-zinc-500">
                Load: {st?.loadavg?.join(" / ") || "-"}
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={`h-full rounded-full transition-all ${barColor(cpuPct)}`}
                  style={{ width: `${Math.min(100, cpuPct)}%` }}
                />
              </div>
            </Card>

            <Card>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                Memoria RAM
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-zinc-900">
                {memPct.toFixed(1)}%
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">
                {fmtBytes(st?.memory?.used)} / {fmtBytes(st?.memory?.total)}
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={`h-full rounded-full transition-all ${barColor(memPct)}`}
                  style={{ width: `${Math.min(100, memPct)}%` }}
                />
              </div>
            </Card>

            <Card>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                Swap
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-zinc-900">
                {swapPct.toFixed(1)}%
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">
                {fmtBytes(st?.swap?.used)} / {fmtBytes(st?.swap?.total)}
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={`h-full rounded-full transition-all ${barColor(swapPct)}`}
                  style={{ width: `${Math.min(100, swapPct)}%` }}
                />
              </div>
            </Card>

            <Card>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                Disco Root (/)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-zinc-900">
                {rootPct.toFixed(1)}%
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">
                {fmtBytes(st?.rootfs?.used)} / {fmtBytes(st?.rootfs?.total)}
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={`h-full rounded-full transition-all ${barColor(rootPct)}`}
                  style={{ width: `${Math.min(100, rootPct)}%` }}
                />
              </div>
            </Card>
          </div>

          {/* Storage pools */}
          {data.storage && data.storage.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.storage.map((s) => {
                const usedPct = s.total ? ((s.used ?? 0) / s.total) * 100 : 0;
                return (
                  <Card key={s.storage} className="p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-zinc-800">
                        Storage: {s.storage}
                      </span>
                      <Badge tone="zinc">{s.type}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      {fmtBytes(s.used)} / {fmtBytes(s.total)} ({usedPct.toFixed(1)}%)
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className={`h-full rounded-full ${barColor(usedPct)}`}
                        style={{ width: `${Math.min(100, usedPct)}%` }}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-2">
            {(
              [
                { id: "guests", label: `VMs y LXC (${data.guests.length})` },
                { id: "docker", label: `Docker & Servicios (VM ${dockerVmId})` },
                { id: "network", label: "Mapa de IPs & Gráficas" },
                { id: "backups", label: "Backups & Discos" },
                { id: "maintenance", label: "Mantenimiento & APT" },
                { id: "tasks", label: `Tareas (${data.tasks.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  activeTab === t.id
                    ? "bg-zinc-900 text-white"
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab: Guests */}
          {activeTab === "guests" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {data.guests.length === 0 ? (
                <Card>
                  <Empty>No hay máquinas virtuales ni contenedores LXC en este nodo.</Empty>
                </Card>
              ) : (
                data.guests.map((g) => {
                  const running = g.status === "running";
                  const memP = g.maxmem ? ((g.mem ?? 0) / g.maxmem) * 100 : 0;
                  const cpuP = (g.cpu ?? 0) * 100;
                  const ipText = g.ips.length > 0 ? g.ips.join(", ") : "Sin IP detectada";
                  const guestKey = `${g.type}-${g.vmid}`;
                  const busy = busyGuestKey === guestKey;

                  return (
                    <Card key={guestKey} className="flex flex-col justify-between gap-3">
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone={g.type === "qemu" ? "blue" : "violet"}>
                                {g.type.toUpperCase()}
                              </Badge>
                              <span className="font-mono text-sm font-semibold text-zinc-900">
                                {g.vmid}
                              </span>
                              <span className="truncate text-sm font-semibold text-zinc-900">
                                {g.name || "sin-nombre"}
                              </span>
                              {g.agentReady && <Badge tone="emerald">Guest Agent</Badge>}
                              {g.protected && (
                                <Badge tone="amber">🔒 Protegida</Badge>
                              )}
                            </div>
                            <p className="mt-1 font-mono text-xs text-zinc-500">
                              IP: {ipText}
                            </p>
                          </div>
                          <Badge tone={running ? "emerald" : "zinc"}>{g.status}</Badge>
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-zinc-600">
                          <span>
                            CPU: {cpuP.toFixed(1)}% ({g.cpus ?? "?"} vCPU)
                          </span>
                          <span>
                            RAM: {fmtBytes(g.mem)} / {fmtBytes(g.maxmem)} ({memP.toFixed(1)}%)
                          </span>
                          <span>Uptime: {fmtUptime(g.uptime)}</span>
                        </div>

                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                          <div
                            className={`h-full rounded-full transition-all ${barColor(memP)}`}
                            style={{ width: `${Math.min(100, memP)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {!running && (
                          <Button
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => handlePowerAction(g, "start")}
                          >
                            ▶ Encender
                          </Button>
                        )}
                        {running && (
                          <Button
                            variant="secondary"
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => handlePowerAction(g, "reboot")}
                          >
                            ↻ Reiniciar
                          </Button>
                        )}
                        {running && (
                          <Button
                            variant="danger"
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy || g.protected}
                            title={
                              g.protected
                                ? "Protegida contra apagado remoto (PROTECTED_VMIDS)"
                                : "Apagar"
                            }
                            onClick={() => handlePowerAction(g, "shutdown")}
                          >
                            ⏻ Apagar
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1.5 text-xs"
                          disabled={busy}
                          onClick={() => setConfigGuest(g)}
                        >
                          ⚙ Config / IP
                        </Button>
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1.5 text-xs"
                          disabled={busy}
                          onClick={() => setSnapshotGuest(g)}
                        >
                          Snapshot
                        </Button>
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1.5 text-xs"
                          disabled={busy}
                          onClick={() => handleCloneGuest(g)}
                        >
                          Clonar
                        </Button>
                        {!running && !g.protected && (
                          <Button
                            variant="danger"
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => handleDeleteGuest(g)}
                          >
                            Eliminar
                          </Button>
                        )}
                        {g.type === "qemu" && running && (
                          <Button
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => setConsoleGuest(g)}
                          >
                            ⌘ Consola
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })
              )}
            </div>
          )}

          {/* Tab: Docker & Servicios */}
          {activeTab === "docker" && (
            <DockerTab
              vmid={dockerVmId}
              onSuccess={(msg) => showToast(msg)}
              onError={(msg) => showToast(msg, true)}
              onContainersLoaded={setCachedContainers}
            />
          )}

          {/* Tab: Mapa de IPs & Gráficas */}
          {activeTab === "network" && <IpMapAndMetricsTab />}

          {/* Tab: Backups & Discos */}
          {activeTab === "backups" && (
            <BackupsAndDisksTab
              guests={data.guests}
              onSuccess={(msg) => showToast(msg)}
              onError={(msg) => showToast(msg, true)}
            />
          )}

          {/* Tab: Maintenance */}
          {activeTab === "maintenance" && (
            <MaintenanceTab
              onSuccess={(msg) => showToast(msg)}
              onError={(msg) => showToast(msg, true)}
            />
          )}

          {/* Tab: Tasks */}
          {activeTab === "tasks" && (
            <Card>
              <h2 className="mb-3 text-sm font-semibold text-zinc-900">
                Últimas Tareas del Nodo ({data.node})
              </h2>
              {data.tasks.length === 0 ? (
                <Empty>No hay tareas recientes registradas.</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 text-zinc-500">
                        <th className="py-2 pr-3 font-medium">Inicio</th>
                        <th className="py-2 pr-3 font-medium">Tipo</th>
                        <th className="py-2 pr-3 font-medium">Usuario</th>
                        <th className="py-2 pr-3 font-medium">Estado</th>
                        <th className="py-2 font-medium text-right">Log</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {data.tasks.map((t) => {
                        const ok = t.status === "OK";
                        const running = !t.status;
                        return (
                          <tr key={t.upid} className="hover:bg-zinc-50">
                            <td className="py-2 pr-3 font-mono text-zinc-600">
                              {new Date(t.starttime * 1000).toLocaleString()}
                            </td>
                            <td className="py-2 pr-3 font-medium text-zinc-800">
                              {t.type} {t.id ? `(${t.id})` : ""}
                            </td>
                            <td className="py-2 pr-3 text-zinc-600">{t.user}</td>
                            <td className="py-2 pr-3">
                              <Badge
                                tone={ok ? "emerald" : running ? "amber" : "red"}
                              >
                                {t.status || "running"}
                              </Badge>
                            </td>
                            <td className="py-2 text-right">
                              <Button
                                variant="ghost"
                                className="px-2 py-1 text-xs"
                                onClick={() => openTaskLog(t)}
                              >
                                Ver log
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </>
      )}

      {/* Modales */}
      <GuestConfigModal
        guest={configGuest}
        onClose={() => setConfigGuest(null)}
        onSuccess={(msg) => {
          showToast(msg);
          loadOverview(true);
        }}
        onError={(msg) => showToast(msg, true)}
      />

      <GuestConsoleModal
        guest={consoleGuest}
        onClose={() => setConsoleGuest(null)}
      />

      <GuestSnapshotsModal
        guest={snapshotGuest}
        onClose={() => setSnapshotGuest(null)}
        onSuccess={(msg) => showToast(msg)}
        onError={(msg) => showToast(msg, true)}
      />

      <CreateGuestModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSuccess={(msg) => {
          showToast(msg);
          loadOverview(true);
        }}
        onError={(msg) => showToast(msg, true)}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        guests={data?.guests ?? []}
        containers={cachedContainers}
        onSwitchTab={setActiveTab}
        onOpenCreate={() => setCreateOpen(true)}
        onOpenConsole={setConsoleGuest}
        onOpenConfig={setConfigGuest}
        onOpenSnapshots={setSnapshotGuest}
        onDockerRestart={async (containerName) => {
          showToast(`Reiniciando contenedor Docker "${containerName}"...`);
          try {
            await proxmoxApi.dockerAction(dockerVmId, containerName, "restart");
            showToast(`Contenedor "${containerName}" reiniciado.`);
          } catch (err) {
            showToast(err instanceof Error ? err.message : String(err), true);
          }
        }}
      />

      {taskLogModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setTaskLogModal(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-zinc-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-zinc-200 pb-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-zinc-900">
                  Log de Tarea: {taskLogModal.task.type}{" "}
                  {taskLogModal.task.id ? `(${taskLogModal.task.id})` : ""}
                </h3>
                <p className="truncate font-mono text-[11px] text-zinc-400">
                  {taskLogModal.task.upid}
                </p>
              </div>
              <Button variant="ghost" onClick={() => setTaskLogModal(null)}>
                ✕
              </Button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-zinc-100 whitespace-pre-wrap break-words">
              {taskLogModal.log}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
