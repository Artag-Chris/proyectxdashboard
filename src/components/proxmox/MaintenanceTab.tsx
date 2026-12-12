"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Loading } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type { ProxmoxAptUpdateItem, ProxmoxReposResponse } from "@/lib/proxmox-types";

interface Props {
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

interface RepoRow {
  path: string;
  index: number;
  enabled: boolean;
  uris: string;
  suites: string;
  components: string;
}

export function MaintenanceTab({ onSuccess, onError }: Props) {
  const [repos, setRepos] = useState<RepoRow[]>([]);
  const [repoErrors, setRepoErrors] = useState<Array<{ path: string; error: string }>>([]);
  const [updates, setUpdates] = useState<ProxmoxAptUpdateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [aptRunning, setAptRunning] = useState(false);
  const [aptLog, setAptLog] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reposData, updatesData] = await Promise.all([
        proxmoxApi.getRepos(),
        proxmoxApi.getAptUpdates(),
      ]);
      const parsed: RepoRow[] = [];
      for (const file of (reposData as ProxmoxReposResponse).files ?? []) {
        (file.repositories ?? []).forEach((repo, idx) => {
          parsed.push({
            path: file.path,
            index: idx,
            enabled: Boolean(repo.Enabled),
            uris: (repo.URIs ?? []).join(" "),
            suites: (repo.Suites ?? []).join(" "),
            components: (repo.Components ?? []).join(" "),
          });
        });
      }
      setRepos(parsed);
      setRepoErrors(reposData.errors ?? []);
      setUpdates(Array.isArray(updatesData) ? updatesData : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([proxmoxApi.getRepos(), proxmoxApi.getAptUpdates()])
      .then(([reposData, updatesData]) => {
        if (cancelled) return;
        const parsed: RepoRow[] = [];
        for (const file of (reposData as ProxmoxReposResponse).files ?? []) {
          (file.repositories ?? []).forEach((repo, idx) => {
            parsed.push({
              path: file.path,
              index: idx,
              enabled: Boolean(repo.Enabled),
              uris: (repo.URIs ?? []).join(" "),
              suites: (repo.Suites ?? []).join(" "),
              components: (repo.Components ?? []).join(" "),
            });
          });
        }
        setRepos(parsed);
        setRepoErrors(reposData.errors ?? []);
        setUpdates(Array.isArray(updatesData) ? updatesData : []);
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
  }, []);

  const handleToggle = async (row: RepoRow) => {
    const key = `${row.path}:${row.index}`;
    setTogglingKey(key);
    try {
      await proxmoxApi.toggleRepo(row.path, row.index, !row.enabled);
      onSuccess(
        `Repositorio ${!row.enabled ? "activado" : "desactivado"}: ${row.path} (#${row.index})`
      );
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setTogglingKey(null);
    }
  };

  const handleAptUpdate = async () => {
    setAptRunning(true);
    setAptLog("Ejecutando apt-get update en el nodo Proxmox...");
    try {
      const res = await proxmoxApi.runAptUpdate();
      setAptLog(res.log || JSON.stringify(res.status, null, 2));
      const exitStatus = String(res.status?.exitstatus || "OK");
      if (exitStatus === "OK") {
        onSuccess("apt-get update finalizado correctamente.");
      } else {
        onError(`apt-get update terminó con estado: ${exitStatus}`);
      }
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAptLog(`Error: ${msg}`);
      onError(msg);
    } finally {
      setAptRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <ErrorBox message={error} />

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Repositorios APT del Nodo
            </h2>
            <p className="text-xs text-zinc-500">
              Activa o desactiva repositorios y actualiza el índice de paquetes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleAptUpdate} disabled={aptRunning}>
              {aptRunning ? "Ejecutando apt-get update..." : "Ejecutar apt-get update"}
            </Button>
            <Button variant="secondary" onClick={load} disabled={loading}>
              Recargar
            </Button>
          </div>
        </div>

        {repoErrors.length > 0 && (
          <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <p className="font-semibold">Advertencias de repositorios:</p>
            {repoErrors.map((e, i) => (
              <p key={i} className="mt-1 font-mono">
                {e.path}: {e.error}
              </p>
            ))}
          </div>
        )}

        {loading ? (
          <Loading />
        ) : repos.length === 0 ? (
          <Empty>No se encontraron repositorios APT.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">Archivo</th>
                  <th className="py-2 pr-3 font-medium">URI</th>
                  <th className="py-2 pr-3 font-medium">Suite / Comp</th>
                  <th className="py-2 pr-3 font-medium">Estado</th>
                  <th className="py-2 font-medium text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {repos.map((r) => {
                  const key = `${r.path}:${r.index}`;
                  return (
                    <tr key={key} className="hover:bg-zinc-50">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-700">
                        {r.path}
                        <span className="ml-1 text-zinc-400">#{r.index}</span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-700">
                        {r.uris}
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-600">
                        {r.suites} {r.components ? `(${r.components})` : ""}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={r.enabled ? "emerald" : "zinc"}>
                          {r.enabled ? "Activo" : "Desactivado"}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1 text-xs"
                          disabled={togglingKey === key}
                          onClick={() => handleToggle(r)}
                        >
                          {togglingKey === key
                            ? "..."
                            : r.enabled
                              ? "Desactivar"
                              : "Activar"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {aptLog && (
          <pre className="mt-4 max-h-72 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-100 whitespace-pre-wrap break-words">
            {aptLog}
          </pre>
        )}
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-900">
            Actualizaciones Pendientes
          </h2>
          {updates.length > 0 && (
            <Badge tone="amber">{updates.length} paquetes</Badge>
          )}
        </div>

        {loading ? (
          <Loading />
        ) : updates.length === 0 ? (
          <p className="text-sm text-emerald-700">
            Sin actualizaciones pendientes (o ejecuta <code>apt-get update</code> primero).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">Paquete</th>
                  <th className="py-2 pr-3 font-medium">Actual</th>
                  <th className="py-2 font-medium">Nueva</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {updates.slice(0, 50).map((u) => (
                  <tr key={u.Package}>
                    <td className="py-2 pr-3 font-mono font-medium text-zinc-800">
                      {u.Package}
                    </td>
                    <td className="py-2 pr-3 font-mono text-zinc-500">
                      {u.OldVersion || "-"}
                    </td>
                    <td className="py-2 font-mono text-emerald-700">{u.Version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
