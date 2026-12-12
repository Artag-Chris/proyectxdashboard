"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Field, Input } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type { ProxmoxGuest, ProxmoxSnapshot } from "@/lib/proxmox-types";

interface Props {
  guest: ProxmoxGuest | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function GuestSnapshotsModal({ guest, onClose, onSuccess, onError }: Props) {
  const [snapshots, setSnapshots] = useState<ProxmoxSnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [snapname, setSnapname] = useState("");
  const [description, setDescription] = useState("");
  const [vmstate, setVmstate] = useState(false);

  const load = useCallback(async () => {
    if (!guest) return;
    setLoading(true);
    try {
      const res = await proxmoxApi.listSnapshots(guest.type, guest.vmid);
      setSnapshots((res.snapshots || []).filter((s) => s.name !== "current"));
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [guest, onError]);

  useEffect(() => {
    if (!guest) return;
    let cancelled = false;

    proxmoxApi
      .listSnapshots(guest.type, guest.vmid)
      .then((res) => {
        if (!cancelled) {
          setSnapshots((res.snapshots || []).filter((s) => s.name !== "current"));
        }
      })
      .catch((err) => {
        if (!cancelled) onError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [guest, onError]);

  if (!guest) return null;

  const handleCreate = async () => {
    const clean = snapname.trim().replace(/[^a-zA-Z0-9_-]/g, "");
    if (!clean) {
      onError("Ingresa un nombre válido para el snapshot (letras, números, guiones).");
      return;
    }
    setBusy(true);
    try {
      await proxmoxApi.snapshotAction(guest.type, guest.vmid, {
        action: "create",
        snapname: clean,
        description: description.trim() || undefined,
        vmstate: guest.type === "qemu" ? vmstate : false,
      });
      onSuccess(`Snapshot "${clean}" creado en ${guest.type.toUpperCase()} ${guest.vmid}`);
      setSnapname("");
      setDescription("");
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (action: "rollback" | "delete", name: string) => {
    const promptText =
      action === "rollback"
        ? `¿Restaurar ${guest.type.toUpperCase()} ${guest.vmid} al snapshot "${name}"? Se perderán cambios posteriores.`
        : `¿Eliminar el snapshot "${name}" de ${guest.type.toUpperCase()} ${guest.vmid}?`;
    if (!window.confirm(promptText)) return;

    setBusy(true);
    try {
      await proxmoxApi.snapshotAction(guest.type, guest.vmid, {
        action,
        snapname: name,
      });
      onSuccess(
        action === "rollback"
          ? `Rollback a "${name}" completado.`
          : `Snapshot "${name}" eliminado.`
      );
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-zinc-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-zinc-200 pb-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-900">
              Snapshots — {guest.type.toUpperCase()} {guest.vmid} ({guest.name || "sin-nombre"})
            </h3>
            <p className="text-xs text-zinc-500">
              Crea puntos de restauración antes de hacer cambios importantes.
            </p>
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Cerrar">
            ✕
          </Button>
        </div>

        {/* Crear snapshot */}
        <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
          <h4 className="mb-3 text-sm font-semibold text-zinc-800">Nuevo Snapshot</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nombre">
              <Input
                value={snapname}
                onChange={(e) => setSnapname(e.target.value)}
                placeholder="antes-de-upgrade"
                disabled={busy}
              />
            </Field>
            <Field label="Descripción (opcional)">
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Backup previo a mantenimiento"
                disabled={busy}
              />
            </Field>
          </div>
          {guest.type === "qemu" && (
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-zinc-600">
              <input
                type="checkbox"
                checked={vmstate}
                onChange={(e) => setVmstate(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 accent-emerald-600"
              />
              Incluir estado de memoria RAM (vmstate)
            </label>
          )}
          <div className="mt-3 flex justify-end">
            <Button onClick={handleCreate} disabled={busy || !snapname.trim()}>
              {busy ? "Procesando..." : "Crear Snapshot"}
            </Button>
          </div>
        </div>

        {/* Listado */}
        {loading ? (
          <p className="py-6 text-center text-sm text-zinc-500">Cargando snapshots...</p>
        ) : snapshots.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-400">
            No hay snapshots creados para este guest.
          </p>
        ) : (
          <div className="space-y-2">
            {snapshots.map((snap) => (
              <div
                key={snap.name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium text-zinc-900">
                      {snap.name}
                    </span>
                    {snap.vmstate ? <Badge tone="blue">+RAM</Badge> : null}
                  </div>
                  <p className="text-xs text-zinc-500">
                    {snap.description || "Sin descripción"}
                    {snap.snaptime
                      ? ` · ${new Date(snap.snaptime * 1000).toLocaleString()}`
                      : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => handleAction("rollback", snap.name)}
                  >
                    Restaurar
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => handleAction("delete", snap.name)}
                  >
                    Eliminar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
