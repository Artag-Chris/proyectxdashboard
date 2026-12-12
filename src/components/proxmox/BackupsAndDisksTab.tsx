"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Loading, Select } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type {
  NodeDiskInfo,
  ProxmoxGuest,
  StorageContentItem,
} from "@/lib/proxmox-types";

interface Props {
  guests: ProxmoxGuest[];
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

function fmtBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "-";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(2)} ${units[i]}`;
}

export function BackupsAndDisksTab({ guests, onSuccess, onError }: Props) {
  const [backups, setBackups] = useState<StorageContentItem[]>([]);
  const [disks, setDisks] = useState<NodeDiskInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedVmid, setSelectedVmid] = useState<string>(
    guests[0] ? String(guests[0].vmid) : "104"
  );
  const [backupMode, setBackupMode] = useState<"snapshot" | "suspend" | "stop">(
    "snapshot"
  );
  const [creatingBackup, setCreatingBackup] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bRes, dRes] = await Promise.all([
        proxmoxApi.getBackups("local"),
        proxmoxApi.getDisks(),
      ]);
      setBackups(Array.isArray(bRes) ? bRes : []);
      setDisks(Array.isArray(dRes) ? dRes : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([proxmoxApi.getBackups("local"), proxmoxApi.getDisks()])
      .then(([bRes, dRes]) => {
        if (cancelled) return;
        setBackups(Array.isArray(bRes) ? bRes : []);
        setDisks(Array.isArray(dRes) ? dRes : []);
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

  const handleCreateBackup = async () => {
    const vmid = Number(selectedVmid);
    if (!Number.isInteger(vmid) || vmid < 1) {
      onError("Selecciona una máquina válida para respaldar.");
      return;
    }
    if (
      !window.confirm(
        `¿Crear backup vzdump de VM/LXC ${vmid} en storage "local" (modo ${backupMode})?`
      )
    ) {
      return;
    }
    setCreatingBackup(true);
    try {
      await proxmoxApi.createBackup({ vmid, storage: "local", mode: backupMode });
      onSuccess(`Backup de VM/LXC ${vmid} creado correctamente.`);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingBackup(false);
    }
  };

  return (
    <div className="space-y-4">
      <ErrorBox message={error} />

      {/* Backups vzdump */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Backups (`vzdump` en storage `local`)
            </h2>
            <p className="text-xs text-zinc-500">
              Crea respaldos completos comprimidos en ZSTD y consulta los existentes.
            </p>
          </div>
          <Button variant="secondary" onClick={load} disabled={loading}>
            ↻ Recargar
          </Button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          <div className="min-w-48 flex-1">
            <Select
              value={selectedVmid}
              onChange={(e) => setSelectedVmid(e.target.value)}
              disabled={creatingBackup}
            >
              {guests.map((g) => (
                <option key={g.vmid} value={String(g.vmid)}>
                  {g.vmid} · {g.name || "sin-nombre"} ({g.type.toUpperCase()})
                </option>
              ))}
            </Select>
          </div>
          <div className="w-36">
            <Select
              value={backupMode}
              onChange={(e) =>
                setBackupMode(e.target.value as "snapshot" | "suspend" | "stop")
              }
              disabled={creatingBackup}
            >
              <option value="snapshot">snapshot</option>
              <option value="suspend">suspend</option>
              <option value="stop">stop</option>
            </Select>
          </div>
          <Button onClick={handleCreateBackup} disabled={creatingBackup}>
            {creatingBackup ? "Creando backup..." : "Crear Backup"}
          </Button>
        </div>

        {loading && backups.length === 0 ? (
          <Loading />
        ) : backups.length === 0 ? (
          <Empty>No hay backups guardados en storage `local` todavía.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">Archivo</th>
                  <th className="py-2 pr-3 font-medium">VMID</th>
                  <th className="py-2 pr-3 font-medium">Tamaño</th>
                  <th className="py-2 font-medium">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {backups.map((b) => (
                  <tr key={b.volid} className="hover:bg-zinc-50">
                    <td className="py-2 pr-3 font-mono text-[11px] text-zinc-800">
                      {b.volid.replace("local:backup/", "")}
                    </td>
                    <td className="py-2 pr-3 font-mono text-zinc-700">
                      {b.vmid ?? "-"}
                    </td>
                    <td className="py-2 pr-3 font-mono text-zinc-600">
                      {fmtBytes(b.size)}
                    </td>
                    <td className="py-2 font-mono text-zinc-500">
                      {b.ctime ? new Date(b.ctime * 1000).toLocaleString() : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Discos físicos SMART */}
      <Card>
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-zinc-900">
            Salud SMART de Discos Físicos
          </h2>
          <p className="text-xs text-zinc-500">
            Estado de hardware reportado por el nodo Proxmox.
          </p>
        </div>

        {loading && disks.length === 0 ? (
          <Loading />
        ) : disks.length === 0 ? (
          <Empty>No se reportaron discos físicos.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">Dispositivo</th>
                  <th className="py-2 pr-3 font-medium">Modelo</th>
                  <th className="py-2 pr-3 font-medium">Tipo</th>
                  <th className="py-2 pr-3 font-medium">Tamaño</th>
                  <th className="py-2 pr-3 font-medium">Uso</th>
                  <th className="py-2 font-medium">Salud SMART</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {disks.map((d) => {
                  const healthy = (d.health || "").toUpperCase() === "PASSED";
                  return (
                    <tr key={d.devpath} className="hover:bg-zinc-50">
                      <td className="py-2 pr-3 font-mono font-semibold text-zinc-900">
                        {d.devpath}
                      </td>
                      <td className="py-2 pr-3 text-zinc-700">{d.model || "-"}</td>
                      <td className="py-2 pr-3 uppercase text-zinc-500">
                        {d.type || "-"}
                      </td>
                      <td className="py-2 pr-3 font-mono text-zinc-600">
                        {fmtBytes(d.size)}
                      </td>
                      <td className="py-2 pr-3 text-zinc-500">{d.used || "-"}</td>
                      <td className="py-2">
                        <Badge tone={healthy ? "emerald" : "amber"}>
                          {d.health || "UNKNOWN"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
