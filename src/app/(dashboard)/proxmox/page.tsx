"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Loading } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type {
  ProxmoxGuest,
  ProxmoxOverviewResponse,
  ProxmoxTask,
} from "@/lib/proxmox-types";
import { GuestConfigModal } from "@/components/proxmox/GuestConfigModal";
import { GuestConsoleModal } from "@/components/proxmox/GuestConsoleModal";
import { GuestSnapshotsModal } from "@/components/proxmox/GuestSnapshotsModal";
import { MaintenanceTab } from "@/components/proxmox/MaintenanceTab";

type TabId = "guests" | "maintenance" | "tasks";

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

function isTunnelGuest(guest: ProxmoxGuest): boolean {
  return (
    guest.vmid === 100 ||
    (guest.name ?? "").toLowerCase().includes("cloudflared")
  );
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
    const tunnelWarning = isTunnelGuest(guest);
    if (tunnelWarning && (action === "shutdown" || action === "stop" || action === "reboot")) {
      const ok = window.confirm(
        `⚠️ ADVERTENCIA CRÍTICA: ${guest.type.toUpperCase()} ${guest.vmid} (${guest.name}) mantiene el túnel Cloudflare hacia Proxmox.\n\nSi lo apagas o reinicias remotamente podrías perder el acceso a este panel.\n\n¿Seguro que deseas ejecutar "${action}"?`
      );
      if (!ok) return;
    } else if (action === "shutdown" || action === "stop") {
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
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                error ? "bg-red-500" : data ? "bg-emerald-500" : "bg-amber-400"
              }`}
            />
            <h1 className="text-lg font-semibold text-zinc-900">
              Proxmox Control Center
            </h1>
            {data?.node && <Badge tone="blue">{data.node}</Badge>}
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {st
              ? `PVE ${st.pveversion?.split("/")[1] || ""} · Uptime ${fmtUptime(st.uptime)} · ${
                  st.cpuinfo?.model || ""
                }`
              : "Administración de nodo, VMs, contenedores LXC, Guest Agent y mantenimiento APT."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-2">
            {(
              [
                { id: "guests", label: `VMs y LXC (${data.guests.length})` },
                { id: "maintenance", label: "Mantenimiento & APT" },
                { id: "tasks", label: `Tareas Recientes (${data.tasks.length})` },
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
                  const tunnel = isTunnelGuest(g);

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
                              {tunnel && <Badge tone="amber">Túnel Cloudflare</Badge>}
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

                      <div className="flex flex-wrap gap-2 pt-1">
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
                            disabled={busy}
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
                          Snapshots
                        </Button>
                        {g.type === "qemu" && running && (
                          <Button
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => setConsoleGuest(g)}
                          >
                            ⌘ Consola &amp; Servicios
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })
              )}
            </div>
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
