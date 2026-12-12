"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Loading } from "@/lib/social-ui";
import { proxmoxApi } from "@/lib/proxmox-api";
import type { IpMapResponse, RrdPoint, RrdTimeframe } from "@/lib/proxmox-types";

function SvgAreaChart({
  title,
  values,
  timestamps,
  color,
  unit = "%",
  maxVal = 100,
}: {
  title: string;
  values: number[];
  timestamps: number[];
  color: string;
  unit?: string;
  maxVal?: number;
}) {
  const width = 560;
  const height = 150;
  const padX = 32;
  const padY = 14;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  if (values.length < 2) {
    return (
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-center text-xs text-zinc-400">
        Sin suficientes puntos RRD para {title}
      </div>
    );
  }

  const latest = values[values.length - 1] ?? 0;
  const peak = Math.max(...values);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;

  const points = values.map((v, idx) => {
    const x = padX + (idx / (values.length - 1)) * plotW;
    const clamped = Math.min(maxVal, Math.max(0, v));
    const y = padY + plotH - (clamped / maxVal) * plotH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${points.join(" L ")}`;
  const areaPath = `${linePath} L ${(padX + plotW).toFixed(1)},${(padY + plotH).toFixed(
    1
  )} L ${padX.toFixed(1)},${(padY + plotH).toFixed(1)} Z`;

  const firstTs = timestamps[0]
    ? new Date(timestamps[0] * 1000).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  const lastTs = timestamps[timestamps.length - 1]
    ? new Date(timestamps[timestamps.length - 1] * 1000).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
        <div className="flex gap-3 font-mono text-xs text-zinc-500">
          <span>
            Actual: <strong className="text-zinc-900">{latest.toFixed(1)}{unit}</strong>
          </span>
          <span>Prom: {avg.toFixed(1)}{unit}</span>
          <span>Pico: {peak.toFixed(1)}{unit}</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full">
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padY + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                y1={y}
                x2={padX + plotW}
                y2={y}
                stroke="#e4e4e7"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="9"
                fill="#71717a"
              >
                {tick}%
              </text>
            </g>
          );
        })}
        <path d={areaPath} fill={color} fillOpacity="0.14" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2" />
      </svg>
      <div className="mt-1 flex justify-between px-8 font-mono text-[10px] text-zinc-400">
        <span>{firstTs}</span>
        <span>{lastTs}</span>
      </div>
    </div>
  );
}

export function IpMapAndMetricsTab() {
  const [ipMap, setIpMap] = useState<IpMapResponse | null>(null);
  const [rrd, setRrd] = useState<RrdPoint[]>([]);
  const [timeframe, setTimeframe] = useState<RrdTimeframe>("hour");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (tf: RrdTimeframe) => {
    setLoading(true);
    setError(null);
    try {
      const [mapRes, rrdRes] = await Promise.all([
        proxmoxApi.getIpMap(),
        proxmoxApi.getRrdMetrics(tf),
      ]);
      setIpMap(mapRes);
      setRrd(rrdRes.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([proxmoxApi.getIpMap(), proxmoxApi.getRrdMetrics(timeframe)])
      .then(([mapRes, rrdRes]) => {
        if (cancelled) return;
        setIpMap(mapRes);
        setRrd(rrdRes.data || []);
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
  }, [timeframe]);

  const validPoints = rrd.filter(
    (p) => typeof p.cpu === "number" || typeof p.memused === "number"
  );
  const cpuValues = validPoints.map((p) => (p.cpu ?? 0) * 100);
  const memValues = validPoints.map((p) =>
    p.memtotal ? ((p.memused ?? 0) / p.memtotal) * 100 : 0
  );
  const timestamps = validPoints.map((p) => p.time);

  return (
    <div className="space-y-4">
      <ErrorBox message={error} />

      {/* Mapa de IPs */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Mapa de IPs &amp; Detección de Conflictos
            </h2>
            <p className="text-xs text-zinc-500">
              Inventario de direcciones IP de VMs y contenedores LXC en el nodo.
            </p>
          </div>
          <Button variant="secondary" onClick={() => load(timeframe)} disabled={loading}>
            ↻ Recargar
          </Button>
        </div>

        {ipMap && ipMap.conflicts.length > 0 && (
          <div className="mb-3 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800">
            <p className="font-semibold">
              ⚠️ Conflictos de IP detectados ({ipMap.conflicts.length}):
            </p>
            {ipMap.conflicts.map((c) => (
              <p key={c.ip} className="mt-1 font-mono">
                IP <strong>{c.ip}</strong> duplicada en VMIDs: {c.vmids.join(", ")}
              </p>
            ))}
          </div>
        )}

        {ipMap && ipMap.conflicts.length === 0 && (
          <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            ✓ Sin conflictos de IP detectados.
          </div>
        )}

        {loading && !ipMap ? (
          <Loading />
        ) : !ipMap || ipMap.entries.length === 0 ? (
          <Empty>No hay guests registrados.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">VMID</th>
                  <th className="py-2 pr-3 font-medium">Nombre</th>
                  <th className="py-2 pr-3 font-medium">Tipo</th>
                  <th className="py-2 pr-3 font-medium">Estado</th>
                  <th className="py-2 font-medium">Direcciones IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {ipMap.entries.map((entry) => (
                  <tr key={`${entry.type}-${entry.vmid}`} className="hover:bg-zinc-50">
                    <td className="py-2 pr-3 font-mono font-semibold text-zinc-900">
                      {entry.vmid}
                    </td>
                    <td className="py-2 pr-3 font-medium text-zinc-800">
                      {entry.name || "sin-nombre"}{" "}
                      {entry.protected && <Badge tone="amber">🔒 Protegida</Badge>}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge tone={entry.type === "qemu" ? "blue" : "violet"}>
                        {entry.type.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3">
                      <Badge tone={entry.status === "running" ? "emerald" : "zinc"}>
                        {entry.status}
                      </Badge>
                    </td>
                    <td className="py-2 font-mono text-zinc-700">
                      {entry.ips.length > 0 ? entry.ips.join(", ") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Gráficas RRD */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              Métricas Históricas del Nodo (RRD)
            </h2>
            <p className="text-xs text-zinc-500">
              Evolución de CPU y memoria RAM recopilada por Proxmox.
            </p>
          </div>
          <div className="flex gap-1">
            {(
              [
                { id: "hour", label: "1 Hora" },
                { id: "day", label: "24 Horas" },
                { id: "week", label: "1 Semana" },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  timeframe === tf.id
                    ? "bg-zinc-900 text-white"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SvgAreaChart
            title="Uso de CPU (%)"
            values={cpuValues}
            timestamps={timestamps}
            color="#10b981"
          />
          <SvgAreaChart
            title="Uso de Memoria RAM (%)"
            values={memValues}
            timestamps={timestamps}
            color="#3b82f6"
          />
        </div>
      </Card>
    </div>
  );
}
