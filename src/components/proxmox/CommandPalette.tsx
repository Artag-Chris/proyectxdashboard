"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/lib/social-ui";
import type { DockerContainerInfo, ProxmoxGuest } from "@/lib/proxmox-types";

export interface PaletteAction {
  id: string;
  label: string;
  hint: string;
  badge?: string;
  onSelect: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  guests: ProxmoxGuest[];
  containers: DockerContainerInfo[];
  onSwitchTab: (
    tab: "guests" | "docker" | "network" | "backups" | "maintenance" | "tasks"
  ) => void;
  onOpenCreate: () => void;
  onOpenConsole: (guest: ProxmoxGuest) => void;
  onOpenConfig: (guest: ProxmoxGuest) => void;
  onOpenSnapshots: (guest: ProxmoxGuest) => void;
  onDockerRestart: (containerName: string) => void;
}

export function CommandPalette({
  open,
  onClose,
  guests,
  containers,
  onSwitchTab,
  onOpenCreate,
  onOpenConsole,
  onOpenConfig,
  onOpenSnapshots,
  onDockerRestart,
}: Props) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const actions: PaletteAction[] = [
    {
      id: "create-guest",
      label: "+ Crear nueva VM QEMU o Contenedor LXC",
      hint: "Asistente de aprovisionamiento rápido",
      badge: "Acción",
      onSelect: onOpenCreate,
    },
    {
      id: "tab-docker",
      label: "Ir a Docker & Servicios (Ubuntu 104)",
      hint: "Contenedores, stacks Compose, puertos y Build Cache",
      badge: "Pestaña",
      onSelect: () => onSwitchTab("docker"),
    },
    {
      id: "tab-network",
      label: "Ir a Mapa de IPs & Gráficas RRD",
      hint: "Detección de conflictos y métricas históricas CPU/RAM",
      badge: "Pestaña",
      onSelect: () => onSwitchTab("network"),
    },
    {
      id: "tab-backups",
      label: "Ir a Backups & Discos SMART",
      hint: "vzdump y salud de hardware",
      badge: "Pestaña",
      onSelect: () => onSwitchTab("backups"),
    },
    {
      id: "tab-maintenance",
      label: "Ir a Mantenimiento & APT",
      hint: "Repositorios y apt-get update",
      badge: "Pestaña",
      onSelect: () => onSwitchTab("maintenance"),
    },
  ];

  for (const g of guests) {
    const title = `${g.vmid} ${g.name || "sin-nombre"}`;
    if (g.type === "qemu" && g.status === "running") {
      actions.push({
        id: `console-${g.vmid}`,
        label: `Consola Remota — ${title}`,
        hint: "Ejecutar comandos vía QEMU Guest Agent",
        badge: "VM",
        onSelect: () => onOpenConsole(g),
      });
    }
    actions.push({
      id: `config-${g.vmid}`,
      label: `Config / IP — ${title}`,
      hint: `${g.type.toUpperCase()} · ${g.status} · ${g.ips.join(", ") || "Sin IP"}`,
      badge: g.type.toUpperCase(),
      onSelect: () => onOpenConfig(g),
    });
    actions.push({
      id: `snap-${g.vmid}`,
      label: `Snapshots — ${title}`,
      hint: "Crear o restaurar punto de control",
      badge: "Snap",
      onSelect: () => onOpenSnapshots(g),
    });
  }

  for (const c of containers) {
    actions.push({
      id: `docker-restart-${c.name}`,
      label: `Reiniciar contenedor Docker: ${c.name}`,
      hint: `${c.state} · ${c.image}`,
      badge: "Docker",
      onSelect: () => onDockerRestart(c.name),
    });
  }

  const q = query.trim().toLowerCase();
  const filtered = q
    ? actions.filter(
        (a) =>
          a.label.toLowerCase().includes(q) ||
          a.hint.toLowerCase().includes(q) ||
          (a.badge || "").toLowerCase().includes(q)
      )
    : actions.slice(0, 14);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-zinc-200 p-3">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar VM, contenedor Docker, pestaña o acción... (Esc para cerrar)"
            className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400"
          />
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-zinc-100">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-xs text-zinc-400">
              Sin coincidencias para &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filtered.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onClose();
                  setQuery("");
                  a.onSelect();
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-zinc-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-zinc-900">
                    {a.label}
                  </p>
                  <p className="truncate text-xs text-zinc-500">{a.hint}</p>
                </div>
                {a.badge && <Badge tone="zinc">{a.badge}</Badge>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
