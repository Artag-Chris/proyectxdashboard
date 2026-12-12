"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input, Select } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type { StorageContentItem } from "@/lib/proxmox-types";

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function CreateGuestModal({ open, onClose, onSuccess, onError }: Props) {
  const [kind, setKind] = useState<"lxc" | "qemu">("lxc");
  const [templates, setTemplates] = useState<StorageContentItem[]>([]);
  const [isos, setIsos] = useState<StorageContentItem[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Common
  const [name, setName] = useState("");
  const [cores, setCores] = useState("2");
  const [memory, setMemory] = useState("1024");
  const [diskGb, setDiskGb] = useState("10");
  const [storage, setStorage] = useState("local-lvm");
  const [ip, setIp] = useState("dhcp");
  const [gateway, setGateway] = useState("192.168.80.1");
  const [startNow, setStartNow] = useState(true);

  // LXC
  const [ostemplate, setOstemplate] = useState("");
  const [password, setPassword] = useState("");
  const [swap, setSwap] = useState("512");

  // QEMU
  const [iso, setIso] = useState("");
  const [cloudInit, setCloudInit] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      proxmoxApi.getStorageContent("local", "vztmpl").catch(() => []),
      proxmoxApi.getStorageContent("local", "iso").catch(() => []),
    ])
      .then(([tmpls, isoList]) => {
        if (cancelled) return;
        setTemplates(tmpls);
        setIsos(isoList);
        if (tmpls.length > 0) setOstemplate((prev) => prev || tmpls[0].volid);
        if (isoList.length > 0) setIso((prev) => prev || isoList[0].volid);
      })
      .finally(() => {
        if (!cancelled) setLoadingAssets(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onError("Ingresa un hostname o nombre.");
      return;
    }

    setSubmitting(true);
    try {
      if (kind === "lxc") {
        if (!ostemplate) {
          onError("Selecciona un template LXC.");
          setSubmitting(false);
          return;
        }
        if (!password || password.length < 5) {
          onError("Ingresa una contraseña root de al menos 5 caracteres.");
          setSubmitting(false);
          return;
        }
        const res = await proxmoxApi.createLxc({
          hostname: name.trim(),
          ostemplate,
          password,
          cores: Number(cores) || 1,
          memory: Number(memory) || 512,
          swap: Number(swap) || 512,
          diskGb: Number(diskGb) || 8,
          storage,
          ip: ip.trim() || "dhcp",
          gateway: ip.trim() !== "dhcp" ? gateway.trim() || undefined : undefined,
          start: startNow,
        });
        onSuccess(`LXC ${res.vmid} (${name.trim()}) creado correctamente.`);
      } else {
        const res = await proxmoxApi.createQemuVm({
          name: name.trim(),
          cores: Number(cores) || 2,
          memory: Number(memory) || 2048,
          diskGb: Number(diskGb) || 20,
          storage,
          iso: !cloudInit && iso ? iso : undefined,
          cloudInit,
          ip: ip.trim() || undefined,
          gateway: ip.trim() !== "dhcp" ? gateway.trim() || undefined : undefined,
          start: startNow,
        });
        onSuccess(`VM QEMU ${res.vmid} (${name.trim()}) creada correctamente.`);
      }
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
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
              Crear Nueva Máquina Virtual / Contenedor LXC
            </h3>
            <p className="text-xs text-zinc-500">
              Asigna automáticamente el próximo VMID disponible en el clúster.
            </p>
          </div>
          <Button variant="ghost" onClick={onClose}>
            ✕
          </Button>
        </div>

        {/* Selector LXC / QEMU */}
        <div className="mb-4 flex gap-2">
          <button
            type="button"
            onClick={() => {
              setKind("lxc");
              setMemory("1024");
              setDiskGb("10");
            }}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
              kind === "lxc"
                ? "border-zinc-900 bg-zinc-900 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            Contenedor LXC (Ligero)
          </button>
          <button
            type="button"
            onClick={() => {
              setKind("qemu");
              setMemory("2048");
              setDiskGb("20");
            }}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
              kind === "qemu"
                ? "border-zinc-900 bg-zinc-900 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            }`}
          >
            VM QEMU (Con Guest Agent)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={kind === "lxc" ? "Hostname" : "Nombre de la VM"}>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={kind === "lxc" ? "ej. redis-cache" : "ej. ubuntu-dev"}
                required
              />
            </Field>
            <Field label="Storage de disco">
              <Input value={storage} onChange={(e) => setStorage(e.target.value)} />
            </Field>
          </div>

          {kind === "lxc" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                label="Template LXC (local)"
                hint={loadingAssets ? "Cargando templates..." : undefined}
              >
                <Select
                  value={ostemplate}
                  onChange={(e) => setOstemplate(e.target.value)}
                  required
                >
                  {templates.length === 0 ? (
                    <option value="">Sin templates encontrados</option>
                  ) : (
                    templates.map((t) => (
                      <option key={t.volid} value={t.volid}>
                        {t.volid.replace("local:vztmpl/", "")}
                      </option>
                    ))
                  )}
                </Select>
              </Field>
              <Field label="Contraseña root">
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 5 caracteres"
                  required
                />
              </Field>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                <input
                  type="checkbox"
                  checked={cloudInit}
                  onChange={(e) => setCloudInit(e.target.checked)}
                  className="accent-emerald-600"
                />
                Usar Cloud-Init en lugar de ISO
              </label>
              {!cloudInit && (
                <Field label="Imagen ISO (local)">
                  <Select value={iso} onChange={(e) => setIso(e.target.value)}>
                    <option value="">(Sin ISO)</option>
                    {isos.map((i) => (
                      <option key={i.volid} value={i.volid}>
                        {i.volid.replace("local:iso/", "")}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="CPU Cores">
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
            <Field label="Disco (GB)">
              <Input
                type="number"
                min={2}
                value={diskGb}
                onChange={(e) => setDiskGb(e.target.value)}
              />
            </Field>
            {kind === "lxc" && (
              <Field label="Swap (MiB)">
                <Input
                  type="number"
                  min={0}
                  step={128}
                  value={swap}
                  onChange={(e) => setSwap(e.target.value)}
                />
              </Field>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label='IP CIDR o "dhcp"'>
              <Input
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                placeholder="dhcp o 192.168.80.60/24"
              />
            </Field>
            <Field label="Gateway (si es IP fija)">
              <Input
                value={gateway}
                onChange={(e) => setGateway(e.target.value)}
                placeholder="192.168.80.1"
                disabled={ip.trim() === "dhcp"}
              />
            </Field>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700">
            <input
              type="checkbox"
              checked={startNow}
              onChange={(e) => setStartNow(e.target.checked)}
              className="accent-emerald-600"
            />
            Iniciar automáticamente después de crear
          </label>

          <div className="flex justify-end gap-2 border-t border-zinc-200 pt-3">
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? "Creando..."
                : kind === "lxc"
                  ? "Crear Contenedor LXC"
                  : "Crear VM QEMU"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
