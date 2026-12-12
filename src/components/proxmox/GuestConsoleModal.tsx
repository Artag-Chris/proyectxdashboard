"use client";

import { useState } from "react";
import { Button, Input, Select } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type { ProxmoxGuest } from "@/lib/proxmox-types";

interface Props {
  guest: ProxmoxGuest | null;
  onClose: () => void;
}

export function GuestConsoleModal({ guest, onClose }: Props) {
  const [command, setCommand] = useState("");
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState(
    "Listo para ejecutar comandos dentro de la VM vía QEMU Guest Agent (sin SSH)..."
  );

  const [serviceMode, setServiceMode] = useState<"systemd" | "docker">("docker");
  const [serviceName, setServiceName] = useState("");

  if (!guest) return null;

  const runExec = async (cmd: string) => {
    const clean = cmd.trim();
    if (!clean) return;
    setRunning(true);
    setOutput(`$ ${clean}\nEjecutando en VM ${guest.vmid}...`);
    try {
      const res = await proxmoxApi.execCommand(guest.vmid, clean);
      const exitLabel = res.timedOut ? "TIMEOUT" : `exit ${res.exitcode ?? "?"}`;
      const body = [
        `$ ${clean}`,
        `[${exitLabel}]`,
        res.stdout || "",
        res.stderr ? `\nSTDERR:\n${res.stderr}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      setOutput(body);
    } catch (err) {
      setOutput(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunning(false);
    }
  };

  const runPerf = async () => {
    setRunning(true);
    setOutput(`Ejecutando diagnóstico de performance en VM ${guest.vmid}...`);
    try {
      const res = await proxmoxApi.getPerformance(guest.vmid);
      setOutput(res.stdout || res.stderr || "Sin salida");
    } catch (err) {
      setOutput(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunning(false);
    }
  };

  const runServiceAction = async (
    action: "list" | "status" | "start" | "stop" | "restart" | "logs"
  ) => {
    if (action !== "list" && !serviceName.trim()) {
      setOutput("Ingresa primero el nombre del servicio o contenedor.");
      return;
    }
    setRunning(true);
    setOutput(
      `[${serviceMode}] ${action}${serviceName.trim() ? ` ${serviceName.trim()}` : ""} en VM ${guest.vmid}...`
    );
    try {
      const res = await proxmoxApi.manageService(guest.vmid, {
        mode: serviceMode,
        action,
        serviceName: serviceName.trim() || undefined,
      });
      setOutput(
        `[${serviceMode} ${action}] [exit ${res.exitcode ?? "?"}]\n${res.stdout || ""}${
          res.stderr ? `\nSTDERR:\n${res.stderr}` : ""
        }`
      );
    } catch (err) {
      setOutput(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-zinc-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-zinc-200 pb-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-900">
              Consola Remota &amp; Servicios — VM {guest.vmid} ({guest.name || "qemu"})
            </h3>
            <p className="text-xs text-zinc-500">
              Ejecución directa mediante QEMU Guest Agent sobre HTTPS (sin SSH).
            </p>
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Cerrar">
            ✕
          </Button>
        </div>

        {/* Botones rápidos */}
        <div className="mb-3 flex flex-wrap gap-2">
          <Button onClick={runPerf} disabled={running}>
            Diagnóstico Performance
          </Button>
          <Button
            variant="secondary"
            disabled={running}
            onClick={() =>
              runExec(
                "systemctl list-units --type=service --state=running,failed --no-pager --no-legend | head -n 40"
              )
            }
          >
            Servicios systemd
          </Button>
          <Button
            variant="secondary"
            disabled={running}
            onClick={() =>
              runExec(
                "docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'"
              )
            }
          >
            Contenedores Docker
          </Button>
          <Button
            variant="secondary"
            disabled={running}
            onClick={() => runExec("ip -br a")}
          >
            Interfaces IP
          </Button>
        </div>

        {/* Gestor rápido de servicios / Docker */}
        <div className="mb-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
          <p className="mb-2 text-xs font-medium text-zinc-600">
            Control rápido de servicios / contenedores
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-32">
              <Select
                value={serviceMode}
                onChange={(e) =>
                  setServiceMode(e.target.value as "systemd" | "docker")
                }
              >
                <option value="docker">Docker</option>
                <option value="systemd">systemd</option>
              </Select>
            </div>
            <div className="min-w-44 flex-1">
              <Input
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder={
                  serviceMode === "docker"
                    ? "Nombre contenedor (ej. n8n, postgres)"
                    : "Nombre servicio (ej. docker, nginx)"
                }
              />
            </div>
            <Button
              variant="secondary"
              disabled={running}
              onClick={() => runServiceAction("status")}
            >
              Estado
            </Button>
            <Button
              variant="secondary"
              disabled={running}
              onClick={() => runServiceAction("logs")}
            >
              Logs
            </Button>
            <Button
              variant="secondary"
              disabled={running}
              onClick={() => runServiceAction("restart")}
            >
              Reiniciar
            </Button>
            <Button
              variant="secondary"
              disabled={running}
              onClick={() => runServiceAction("start")}
            >
              Iniciar
            </Button>
            <Button
              variant="danger"
              disabled={running}
              onClick={() => runServiceAction("stop")}
            >
              Detener
            </Button>
          </div>
        </div>

        {/* Barra de comandos bash */}
        <form
          className="mb-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            runExec(command);
          }}
        >
          <Input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Ej: free -h  |  docker compose ps  |  systemctl status docker"
            className="font-mono text-xs"
            disabled={running}
          />
          <Button type="submit" disabled={running || !command.trim()}>
            {running ? "Ejecutando..." : "Ejecutar"}
          </Button>
        </form>

        {/* Terminal */}
        <pre className="max-h-96 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100 whitespace-pre-wrap break-words">
          {output}
        </pre>
      </div>
    </div>
  );
}
