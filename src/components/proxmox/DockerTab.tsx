"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Input, Loading } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type { ComposeStackInfo, DockerContainerInfo } from "@/lib/proxmox-types";

interface Props {
  vmid?: number;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
  onContainersLoaded?: (containers: DockerContainerInfo[]) => void;
}

export function DockerTab({
  vmid = 104,
  onSuccess,
  onError,
  onContainersLoaded,
}: Props) {
  const [containers, setContainers] = useState<DockerContainerInfo[]>([]);
  const [stacks, setStacks] = useState<ComposeStackInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [onlyRunning, setOnlyRunning] = useState(false);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pruning, setPruning] = useState(false);
  const [portsOutput, setPortsOutput] = useState<string | null>(null);
  const [loadingPorts, setLoadingPorts] = useState(false);

  const [logModal, setLogModal] = useState<{ title: string; content: string } | null>(
    null
  );

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, sRes] = await Promise.all([
        proxmoxApi.getDockerContainers(vmid, true),
        proxmoxApi.getComposeStacks(vmid),
      ]);
      setContainers(cRes.containers || []);
      setStacks(sRes.stacks || []);
      onContainersLoaded?.(cRes.containers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [vmid, onContainersLoaded]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      proxmoxApi.getDockerContainers(vmid, true),
      proxmoxApi.getComposeStacks(vmid),
    ])
      .then(([cRes, sRes]) => {
        if (cancelled) return;
        setContainers(cRes.containers || []);
        setStacks(sRes.stacks || []);
        onContainersLoaded?.(cRes.containers || []);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vmid, onContainersLoaded]);

  const handleDockerAction = async (
    name: string,
    action: "start" | "stop" | "restart" | "logs"
  ) => {
    const key = `c:${name}:${action}`;
    setBusyKey(key);
    try {
      const res = await proxmoxApi.dockerAction(vmid, name, action, 100);
      if (action === "logs") {
        setLogModal({
          title: `Logs de ${name}`,
          content: res.stdout || res.stderr || "(sin logs)",
        });
      } else {
        onSuccess(`Docker ${action} ejecutado en "${name}"`);
        await fetchAll();
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleComposeAction = async (
    stack: ComposeStackInfo,
    action: "up" | "pull_up" | "restart" | "down" | "logs"
  ) => {
    if (
      action === "down" &&
      !window.confirm(`¿Detener y desmontar el stack "${stack.Name}" (docker compose down)?`)
    ) {
      return;
    }
    const key = `s:${stack.Name}:${action}`;
    setBusyKey(key);
    try {
      const res = await proxmoxApi.composeAction(vmid, stack.ConfigFiles, action);
      if (action === "logs") {
        setLogModal({
          title: `Compose Logs — ${stack.Name}`,
          content: res.stdout || res.stderr || "(sin logs)",
        });
      } else {
        onSuccess(`Stack "${stack.Name}": ${action} completado.`);
        if (res.stdout || res.stderr) {
          setLogModal({
            title: `Compose ${action} — ${stack.Name}`,
            content: `${res.stdout || ""}${res.stderr ? `\n${res.stderr}` : ""}`.trim(),
          });
        }
        await fetchAll();
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handlePruneCache = async () => {
    if (
      !window.confirm(
        "¿Limpiar Docker Build Cache y ejecutar fstrim -v / en Ubuntu 104? (No borra contenedores ni volúmenes)."
      )
    ) {
      return;
    }
    setPruning(true);
    try {
      const res = await proxmoxApi.dockerPruneCache(vmid, true);
      onSuccess("Limpieza de Build Cache + fstrim completada.");
      setLogModal({
        title: "Resultado: Build Cache Prune + fstrim",
        content: `${res.stdout || ""}${res.stderr ? `\nSTDERR:\n${res.stderr}` : ""}`.trim(),
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setPruning(false);
    }
  };

  const handleLoadPorts = async () => {
    setLoadingPorts(true);
    try {
      const res = await proxmoxApi.getOpenPorts(vmid);
      setPortsOutput(res.stdout || res.stderr || "(sin salida)");
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingPorts(false);
    }
  };

  const activeCount = containers.filter((c) => c.state === "running").length;
  const filtered = containers.filter((c) => {
    if (onlyRunning && c.state !== "running") return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.image.toLowerCase().includes(q) ||
      c.ports.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <ErrorBox message={error} />

      {/* Contenedores Docker */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-zinc-900">
                Contenedores Docker (VM {vmid})
              </h2>
              <Badge tone="emerald">{activeCount} activos</Badge>
              <Badge tone="zinc">{containers.length} totales</Badge>
            </div>
            <p className="text-xs text-zinc-500">
              Métricas en vivo de CPU, memoria y red vía QEMU Guest Agent.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={handlePruneCache} disabled={pruning}>
              {pruning ? "Limpiando..." : "Limpiar Build Cache + fstrim"}
            </Button>
            <Button variant="secondary" onClick={fetchAll} disabled={loading}>
              {loading ? "Cargando..." : "↻ Recargar"}
            </Button>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="min-w-56 flex-1">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar por nombre, imagen o puerto..."
            />
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs text-zinc-600">
            <input
              type="checkbox"
              checked={onlyRunning}
              onChange={(e) => setOnlyRunning(e.target.checked)}
              className="accent-emerald-600"
            />
            Solo activos
          </label>
        </div>

        {loading && containers.length === 0 ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty>No se encontraron contenedores con ese filtro.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">Contenedor</th>
                  <th className="py-2 pr-3 font-medium">Estado</th>
                  <th className="py-2 pr-3 font-medium">CPU / RAM</th>
                  <th className="py-2 pr-3 font-medium">Puertos</th>
                  <th className="py-2 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filtered.map((c) => {
                  const running = c.state === "running";
                  return (
                    <tr key={c.id || c.name} className="hover:bg-zinc-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-mono font-semibold text-zinc-900">{c.name}</p>
                        <p className="max-w-xs truncate font-mono text-[11px] text-zinc-400">
                          {c.image}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={running ? "emerald" : "zinc"}>{c.state}</Badge>
                        <p className="mt-0.5 text-[11px] text-zinc-500">{c.status}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-700">
                        {running ? (
                          <>
                            <p>CPU: {c.cpuPerc || "-"}</p>
                            <p className="text-zinc-500">
                              RAM: {c.memUsage || "-"} {c.memPerc ? `(${c.memPerc})` : ""}
                            </p>
                          </>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="max-w-xs py-2.5 pr-3 font-mono text-[11px] text-zinc-600 break-words">
                        {c.ports || <span className="text-zinc-400">—</span>}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          {!running && (
                            <Button
                              className="px-2 py-1 text-xs"
                              disabled={busyKey !== null}
                              onClick={() => handleDockerAction(c.name, "start")}
                            >
                              Start
                            </Button>
                          )}
                          {running && (
                            <>
                              <Button
                                variant="secondary"
                                className="px-2 py-1 text-xs"
                                disabled={busyKey !== null}
                                onClick={() => handleDockerAction(c.name, "restart")}
                              >
                                Restart
                              </Button>
                              <Button
                                variant="danger"
                                className="px-2 py-1 text-xs"
                                disabled={busyKey !== null}
                                onClick={() => handleDockerAction(c.name, "stop")}
                              >
                                Stop
                              </Button>
                            </>
                          )}
                          <Button
                            variant="ghost"
                            className="px-2 py-1 text-xs"
                            disabled={busyKey !== null}
                            onClick={() => handleDockerAction(c.name, "logs")}
                          >
                            Logs
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Docker Compose Stacks */}
      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Docker Compose Stacks ({stacks.length})
            </h2>
            <p className="text-xs text-zinc-500">
              Controla proyectos completos (`up -d`, `pull + up`, `restart`, `down`, `logs`).
            </p>
          </div>
        </div>

        {stacks.length === 0 ? (
          <Empty>No se detectaron stacks de Docker Compose en VM {vmid}.</Empty>
        ) : (
          <div className="space-y-2">
            {stacks.map((s) => (
              <div
                key={s.Name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-zinc-900">
                      {s.Name}
                    </span>
                    <Badge
                      tone={s.Status.toLowerCase().includes("running") ? "emerald" : "zinc"}
                    >
                      {s.Status}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500">
                    {s.ConfigFiles}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    className="px-2.5 py-1 text-xs"
                    disabled={busyKey !== null}
                    onClick={() => handleComposeAction(s, "up")}
                  >
                    Up
                  </Button>
                  <Button
                    variant="secondary"
                    className="px-2.5 py-1 text-xs"
                    disabled={busyKey !== null}
                    onClick={() => handleComposeAction(s, "pull_up")}
                  >
                    Pull &amp; Up
                  </Button>
                  <Button
                    variant="secondary"
                    className="px-2.5 py-1 text-xs"
                    disabled={busyKey !== null}
                    onClick={() => handleComposeAction(s, "restart")}
                  >
                    Restart
                  </Button>
                  <Button
                    variant="ghost"
                    className="px-2.5 py-1 text-xs"
                    disabled={busyKey !== null}
                    onClick={() => handleComposeAction(s, "logs")}
                  >
                    Logs
                  </Button>
                  <Button
                    variant="danger"
                    className="px-2.5 py-1 text-xs"
                    disabled={busyKey !== null}
                    onClick={() => handleComposeAction(s, "down")}
                  >
                    Down
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Puertos escuchando */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Puertos Escuchando (TCP/UDP en VM {vmid})
            </h2>
            <p className="text-xs text-zinc-500">
              Inspección rápida con <code>ss -tulpn</code>.
            </p>
          </div>
          <Button variant="secondary" onClick={handleLoadPorts} disabled={loadingPorts}>
            {loadingPorts ? "Consultando..." : portsOutput ? "↻ Actualizar puertos" : "Ver puertos"}
          </Button>
        </div>
        {portsOutput && (
          <pre className="mt-3 max-h-72 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-100 whitespace-pre-wrap break-words">
            {portsOutput}
          </pre>
        )}
      </Card>

      {/* Modal de Logs */}
      {logModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setLogModal(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-zinc-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-zinc-200 pb-2">
              <h3 className="text-sm font-semibold text-zinc-900">{logModal.title}</h3>
              <Button variant="ghost" onClick={() => setLogModal(null)}>
                ✕
              </Button>
            </div>
            <pre className="max-h-[65vh] overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-zinc-100 whitespace-pre-wrap break-words">
              {logModal.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
