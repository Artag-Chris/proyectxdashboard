"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type { ProxmoxGuest } from "@/lib/proxmox-types";

interface Props {
  guest: ProxmoxGuest | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function GuestConfigModal({ guest, onClose, onSuccess, onError }: Props) {
  const [loading, setLoading] = useState(false);
  const [savingRes, setSavingRes] = useState(false);
  const [savingIp, setSavingIp] = useState(false);

  const [cores, setCores] = useState("");
  const [memory, setMemory] = useState("");
  const [extraMem, setExtraMem] = useState("");
  const [onboot, setOnboot] = useState(false);
  const [description, setDescription] = useState("");

  const [ip, setIp] = useState("");
  const [gateway, setGateway] = useState("");
  const [nameserver, setNameserver] = useState("");
  const [currentNetSummary, setCurrentNetSummary] = useState("");

  useEffect(() => {
    if (!guest) return;
    let cancelled = false;

    const run = async () => {
      try {
        const d = await proxmoxApi.getGuestDetails(guest.type, guest.vmid);
        if (cancelled) return;
        const cfg = d.config || {};
        setCores(cfg.cores !== undefined ? String(cfg.cores) : "");
        setMemory(cfg.memory !== undefined ? String(cfg.memory) : "");
        setExtraMem(
          guest.type === "qemu"
            ? cfg.balloon !== undefined
              ? String(cfg.balloon)
              : ""
            : cfg.swap !== undefined
              ? String(cfg.swap)
              : ""
        );
        setOnboot(Boolean(cfg.onboot));
        setDescription(cfg.description ? String(cfg.description) : "");
        setNameserver(cfg.nameserver ? String(cfg.nameserver) : "");
        setIp("");
        setGateway("");

        const netRaw =
          guest.type === "lxc"
            ? String(cfg.net0 || "Sin net0")
            : String(cfg.ipconfig0 || cfg.net0 || "Sin ipconfig0");
        setCurrentNetSummary(netRaw);
      } catch (err) {
        if (!cancelled) onError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [guest, onError]);

  if (!guest) return null;

  const handleSaveResources = async () => {
    setSavingRes(true);
    try {
      const payload: {
        cores?: string;
        memory?: string;
        balloon?: string;
        swap?: string;
        onboot?: boolean;
        description?: string;
      } = {
        cores,
        memory,
        onboot,
        description,
      };
      if (guest.type === "qemu") {
        payload.balloon = extraMem;
      } else {
        payload.swap = extraMem;
      }
      await proxmoxApi.updateConfig(guest.type, guest.vmid, payload);
      onSuccess(`Recursos actualizados para ${guest.type.toUpperCase()} ${guest.vmid}`);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingRes(false);
    }
  };

  const handleSaveIp = async () => {
    if (!ip.trim()) {
      onError('Ingresa una IP en formato CIDR (ej. 192.168.80.50/24) o "dhcp".');
      return;
    }
    setSavingIp(true);
    try {
      const res = await proxmoxApi.updateIp(guest.type, guest.vmid, {
        ip: ip.trim(),
        gateway: gateway.trim() || undefined,
        nameserver: nameserver.trim() || undefined,
      });
      onSuccess(res.note || `IP actualizada para ${guest.type.toUpperCase()} ${guest.vmid}`);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingIp(false);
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
              Configurar {guest.type.toUpperCase()} {guest.vmid} ({guest.name || "sin-nombre"})
            </h3>
            <p className="text-xs text-zinc-500">
              Ajusta CPU, memoria, arranque automático y configuración de red.
            </p>
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Cerrar">
            ✕
          </Button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-zinc-500">Cargando configuración...</p>
        ) : (
          <div className="space-y-5">
            {/* Recursos */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4">
              <h4 className="mb-3 text-sm font-semibold text-zinc-800">Recursos (CPU / RAM)</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Cores CPU">
                  <Input
                    type="number"
                    min={1}
                    value={cores}
                    onChange={(e) => setCores(e.target.value)}
                  />
                </Field>
                <Field label="RAM (MiB)">
                  <Input
                    type="number"
                    min={128}
                    step={128}
                    value={memory}
                    onChange={(e) => setMemory(e.target.value)}
                  />
                </Field>
                <Field
                  label={guest.type === "qemu" ? "Balloon mínimo (MiB)" : "Swap (MiB)"}
                  hint={guest.type === "qemu" ? "0 desactiva ballooning" : undefined}
                >
                  <Input
                    type="number"
                    min={0}
                    step={128}
                    value={extraMem}
                    onChange={(e) => setExtraMem(e.target.value)}
                  />
                </Field>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Descripción / Notas">
                  <Input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Opcional"
                  />
                </Field>
                <div className="flex items-end pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700">
                    <input
                      type="checkbox"
                      checked={onboot}
                      onChange={(e) => setOnboot(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300 accent-emerald-600"
                    />
                    Iniciar automáticamente al arrancar el nodo (onboot)
                  </label>
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <Button onClick={handleSaveResources} disabled={savingRes}>
                  {savingRes ? "Guardando..." : "Guardar Recursos"}
                </Button>
              </div>
            </div>

            {/* Red / IP */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4">
              <h4 className="mb-1 text-sm font-semibold text-zinc-800">Red / Cambiar IP</h4>
              <p className="mb-3 break-all font-mono text-xs text-zinc-500">
                Actual: {currentNetSummary}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label='IP CIDR o "dhcp"'>
                  <Input
                    value={ip}
                    onChange={(e) => setIp(e.target.value)}
                    placeholder="192.168.80.50/24"
                  />
                </Field>
                <Field label="Gateway (opcional)">
                  <Input
                    value={gateway}
                    onChange={(e) => setGateway(e.target.value)}
                    placeholder="192.168.80.1"
                  />
                </Field>
                <Field label="DNS (opcional)">
                  <Input
                    value={nameserver}
                    onChange={(e) => setNameserver(e.target.value)}
                    placeholder="1.1.1.1 8.8.8.8"
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <Button variant="secondary" onClick={handleSaveIp} disabled={savingIp}>
                  {savingIp ? "Aplicando..." : "Aplicar Configuración de IP"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
