"use client";

import { useCallback, useEffect, useState } from "react";
import { cvApi, getCvSession } from "@/lib/cv-api";
import {
  APPROVAL_LABELS,
  COMPANY_STATUS_LABELS,
  DiscoverySourcePreset,
  OutreachApprovalStatus,
  OutreachCompanyItem,
  OutreachCompanyStatus,
  OutreachDraftItem,
  OutreachEventType,
  OutreachLanguage,
  OutreachSegment,
  OutreachStats,
  SEGMENT_LABELS,
  countWords,
} from "./types";

type Tab = "queue" | "companies" | "radar" | "local_colombia";

const APPROVAL_BADGE: Record<OutreachApprovalStatus, string> = {
  pending_review: "bg-amber-100 text-amber-800",
  approved: "bg-sky-100 text-sky-800",
  rejected: "bg-zinc-100 text-zinc-500",
  sent: "bg-emerald-100 text-emerald-800",
};

const COMPANY_BADGE: Record<OutreachCompanyStatus, string> = {
  discovered: "bg-zinc-100 text-zinc-700",
  qualified: "bg-sky-100 text-sky-800",
  disqualified: "bg-zinc-100 text-zinc-500",
  in_outreach: "bg-amber-100 text-amber-800",
  replied: "bg-emerald-100 text-emerald-800",
  archived: "bg-zinc-100 text-zinc-500",
};

const COLOMBIA_CITIES = [
  "Bogotá",
  "Medellín",
  "Pereira / Eje Cafetero",
  "Cali",
  "Barranquilla",
];

function ScoreChip({ score }: { score: number }) {
  const cls =
    score >= 80
      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
      : score >= 70
        ? "text-amber-700 bg-amber-50 border-amber-200"
        : "text-red-700 bg-red-50 border-red-200";
  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${cls}`}>
      {score}
    </span>
  );
}

function SocialBadges({
  links,
}: {
  links?: OutreachCompanyItem["socialLinks"];
}) {
  if (!links) return <span className="text-zinc-400">—</span>;
  const labels: Array<[string, string]> = [
    ["linkedin", "LI"],
    ["instagram", "IG"],
    ["facebook", "FB"],
    ["x", "X"],
    ["youtube", "YT"],
    ["tiktok", "TT"],
    ["github", "GH"],
  ];
  const entries = labels
    .map(([key, label]) => ({
      key,
      label,
      url: links[key as keyof typeof links],
    }))
    .filter((e): e is { key: string; label: string; url: string } => Boolean(e.url));

  if (entries.length === 0) return <span className="text-zinc-400">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {entries.map((e) => (
        <a
          key={e.key}
          href={e.url}
          target="_blank"
          rel="noreferrer"
          className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 hover:border-emerald-400 hover:text-emerald-700"
        >
          {e.label}
        </a>
      ))}
    </div>
  );
}

function parseBulkLines(
  raw: string,
  defaults: {
    segment: OutreachSegment;
    language: OutreachLanguage;
    countryRegion?: string;
    sourceQuery?: string;
  },
) {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => {
      const parts = line.split(/[|,;]/).map((p) => p.trim());
      const domain = parts[0];
      const contactEmail = parts[1] && parts[1].includes("@") ? parts[1] : undefined;
      const contactName = parts[2] || undefined;
      const cityOrRegion = parts[3] || defaults.countryRegion || undefined;
      return {
        domain,
        segment: defaults.segment,
        language: defaults.language,
        countryRegion: cityOrRegion,
        contactEmail,
        contactName,
        sourceQuery: defaults.sourceQuery || undefined,
        fetchWebsite: true,
      };
    });
}

export default function CvOutreachPage() {
  const [tab, setTab] = useState<Tab>("queue");
  const [draftStatusFilter, setDraftStatusFilter] =
    useState<OutreachApprovalStatus>("pending_review");
  const [companyStatusFilter, setCompanyStatusFilter] = useState("");
  const [drafts, setDrafts] = useState<OutreachDraftItem[]>([]);
  const [companies, setCompanies] = useState<OutreachCompanyItem[]>([]);
  const [localCompanies, setLocalCompanies] = useState<OutreachCompanyItem[]>([]);
  const [localDrafts, setLocalDrafts] = useState<OutreachDraftItem[]>([]);
  const [stats, setStats] = useState<OutreachStats | null>(null);
  const [sources, setSources] = useState<DiscoverySourcePreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [edits, setEdits] = useState<
    Record<string, { subject: string; bodyText: string }>
  >({});
  const [contactEdits, setContactEdits] = useState<Record<string, string>>({});

  // Global importer
  const [globalText, setGlobalText] = useState("");
  const [globalSegment, setGlobalSegment] =
    useState<OutreachSegment>("ai_startup");
  const [globalLang, setGlobalLang] = useState<OutreachLanguage>("en");
  const [globalSourceQuery, setGlobalSourceQuery] = useState("");

  // Local Colombia importer
  const [colText, setColText] = useState("");
  const [colCity, setColCity] = useState("Bogotá, Colombia");
  const [colSourceQuery, setColSourceQuery] = useState("local_colombia");

  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [
        statsRes,
        draftsRes,
        companiesRes,
        sourcesRes,
        colCompRes,
        colDraftsRes,
      ] = await Promise.all([
        cvApi.get<OutreachStats>("/outreach/stats"),
        cvApi.get<OutreachDraftItem[]>(
          `/outreach/drafts?status=${draftStatusFilter}`,
        ),
        cvApi.get<OutreachCompanyItem[]>(
          `/outreach/companies${companyStatusFilter ? `?status=${companyStatusFilter}` : ""}`,
        ),
        cvApi.get<DiscoverySourcePreset[]>("/outreach/sources"),
        cvApi.get<OutreachCompanyItem[]>(
          "/outreach/companies?segment=local_colombia",
        ),
        cvApi.get<OutreachDraftItem[]>(
          "/outreach/drafts?segment=local_colombia",
        ),
      ]);
      setStats(statsRes);
      setDrafts(draftsRes);
      setCompanies(companiesRes);
      setSources(sourcesRes);
      setLocalCompanies(colCompRes);
      setLocalDrafts(colDraftsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando outreach");
    } finally {
      setLoading(false);
    }
  }, [draftStatusFilter, companyStatusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function getEdit(draft: OutreachDraftItem) {
    return (
      edits[draft.id] ?? {
        subject: draft.subject,
        bodyText: draft.bodyText,
      }
    );
  }

  async function runAction(id: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      await fn();
      setMessage(okMsg);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error ejecutando acción");
    } finally {
      setBusyId(null);
    }
  }

  async function submitDiscover(
    raw: string,
    defaults: {
      segment: OutreachSegment;
      language: OutreachLanguage;
      countryRegion?: string;
      sourceQuery?: string;
    },
    clearFn: () => void,
  ) {
    const targets = parseBulkLines(raw, defaults);
    if (targets.length === 0) {
      setError("Agrega al menos un dominio (uno por línea).");
      return;
    }
    setDiscoverBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await cvApi.post<{
        processed: Array<{ domain: string; draftId: string | null }>;
        skipped: Array<{ domain: string; reason: string }>;
      }>("/outreach/discover", {
        targets,
        sourceQuery: defaults.sourceQuery,
      });
      const qualified = res.processed.filter((p) => p.draftId).length;
      setMessage(
        `Procesadas ${res.processed.length} empresas (${qualified} borradores en revisión, ${res.skipped.length} omitidas por dedup/inválidas).`,
      );
      clearFn();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error en discovery");
    } finally {
      setDiscoverBusy(false);
    }
  }

  function copyText(text: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setMessage(`Query copiada: ${text}`);
    }
  }

  function buildExternalAiPrompt(draft: OutreachDraftItem): string {
    const hooks = (draft.company.evidenceHooks ?? [])
      .map((h) => `- ${h.fact} (Fuente: ${h.url})`)
      .join("\n");
    const gaps = (draft.company.honestGaps ?? []).map((g) => g.skill).join(", ");
    const langLabel = draft.language === "es" ? "español natural y directo" : "natural, direct English";

    return [
      `Actúa como un editor experto de correos técnicos en frío (cold outreach).`,
      `Redacta un correo humano, breve y sin clichés de ventas en ${langLabel}.`,
      ``,
      `REGLAS ESTRICTAS:`,
      `- Máximo 120 palabras en el cuerpo (hard limit < 140).`,
      `- NO inventes experiencia ni datos que no estén abajo.`,
      `- Menciona 1 hecho real de la empresa tomado de los evidence hooks (ignora texto basura de portales como "Descripción de la oferta" o "A convenir").`,
      `- Si hay honest gaps, menciona máximo 1 línea transparente (sin sonar negativo).`,
      `- Incluye este link exacto: ${draft.artagCaseStudyUrl ?? "https://www.artagdev.com.co/case-studies?utm_source=cold_email&utm_campaign=cv_harness_q1_2027"}`,
      `- Devuelve únicamente:`,
      `  Asunto: ...`,
      `  Cuerpo:`,
      `  ...`,
      ``,
      `EMPRESA: ${draft.company.companyName} (${draft.company.domain})`,
      `CONTACTO: ${draft.company.contactName ?? "Equipo técnico"} ${draft.company.contactRole ? `(${draft.company.contactRole})` : ""}`,
      `EVIDENCE HOOKS:`,
      hooks || "(sin hooks)",
      `HONEST GAPS: ${gaps || "ninguno"}`,
      ``,
      `MI PERFIL REAL (Christian Henao — Colombia / LATAM):`,
      `- Si tienes búsqueda/navegación web, revisa primero mi portafolio y GitHub para confirmar exactamente qué tecnologías y proyectos reales uso:`,
      `  • Portafolio: https://www.artagdev.com.co`,
      `  • GitHub: https://github.com/Artag-Chris`,
      `  • LinkedIn: https://www.linkedin.com/in/artag`,
      `- Rol: Senior Full-Stack & AI Systems Engineer (America/Bogota).`,
      `- Stack confirmado en producción: TypeScript, JavaScript, Node.js, NestJS, Express, React, Next.js, PostgreSQL, pgvector, Prisma, Redis, BullMQ, Docker, Rust, LLMs / AI Agents / RAG / Semantic Caching, WhatsApp / Webhooks, Vitest / Jest, CI/CD, Linux / Nginx.`,
      `- Caso 1: Atiende — agente IA multicanal en producción (NestJS, PostgreSQL/pgvector, BullMQ/Redis) con deduplicación de webhooks, caching semántico (~30% menos costo LLM) y handoff humano.`,
      `- Caso 2: Doc Harness / WhatsApp Ops — flujos IA estructurados y sistemas en tiempo real (1.000+ mensajes diarios).`,
      `- Caso 3: CV Harness — pipeline de IA event-driven (NestJS, Rust scraper, PostgreSQL/pgvector, BullMQ/Redis) con control de presupuesto LLM.`,
      `- Regla extra: NO inventes tecnologías ni afirmes experiencia en producción en los honest gaps; cruza con mi GitHub / artagdev.com.co.`,
    ].join("\n");
  }

  function openInGmail(
    toEmail: string,
    subject: string,
    bodyText: string,
  ) {
    const params = new URLSearchParams({
      view: "cm",
      fs: "1",
      to: toEmail.trim(),
      su: subject,
      body: bodyText,
    });
    window.open(
      `https://mail.google.com/mail/?${params.toString()}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function copyExternalAiPrompt(draft: OutreachDraftItem) {
    const prompt = buildExternalAiPrompt(draft);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(prompt);
      setMessage(
        `Prompt copiado para ${draft.company.companyName}. Pégalo en ChatGPT/Gemini, copia la respuesta y pégala en el borrador.`,
      );
    }
  }

  async function downloadSocials(format: "json" | "csv", segment?: string) {
    setError(null);
    setMessage(null);
    try {
      const base = process.env.NEXT_PUBLIC_CV_API_URL || "http://localhost:3100/api";
      const params = new URLSearchParams({ format, all: "true" });
      if (segment) params.set("segment", segment);
      const session = getCvSession();
      const res = await fetch(`${base}/outreach/export/socials?${params.toString()}`, {
        headers: session.accessToken
          ? { Authorization: `Bearer ${session.accessToken}` }
          : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = segment
        ? `outreach-socials-${segment}.${format}`
        : `outreach-socials.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage(`Exportado outreach-socials.${format} para social-harness.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error exportando redes sociales",
      );
    }
  }

  async function syncFromVacancies() {
    setSyncBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await cvApi.post<{
        scanned: number;
        selected: number;
        processed: Array<{ draftId: string | null }>;
        skippedReasons: {
          thirdPartyBoard: number;
          unresolvedDomain?: number;
          confidentialCompany: number;
          duplicateDomain: number;
        };
      }>("/outreach/sync-from-vacancies", { limit: 5 });
      const created = res.processed.filter((p) => p.draftId).length;
      setMessage(
        `Sync desde Vacantes: ${res.selected} nuevas procesadas (${created} borradores en pending_review). Omitidas: ${res.skippedReasons.unresolvedDomain ?? 0} sin dominio resuelto, ${res.skippedReasons.duplicateDomain} duplicadas, ${res.skippedReasons.confidentialCompany} confidenciales (${res.skippedReasons.thirdPartyBoard} venían de portales terceros).`,
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error sincronizando desde vacantes",
      );
    } finally {
      setSyncBusy(false);
    }
  }

  const globalSources = sources.filter((s) => s.scope === "global");
  const colombiaSources = sources.filter((s) => s.scope === "local_colombia");
  const pendingCount = stats?.draftsByStatus?.pending_review ?? 0;
  const colSent = localDrafts.filter((d) => d.approvalStatus === "sent").length;
  const colPending = localDrafts.filter(
    (d) => d.approvalStatus === "pending_review",
  ).length;
  const colReplied = localCompanies.filter((c) => c.status === "replied").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">
            Hidden Market Radar & Outreach
          </h1>
          <p className="text-sm text-zinc-500">
            Prospección honesta con gate obligatorio{" "}
            <span className="font-medium text-emerald-700">
              human-in-the-loop
            </span>
            . Ningún correo sale automáticamente.
          </p>
        </div>
        {stats && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              disabled={syncBusy}
              onClick={() => void syncFromVacancies()}
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              {syncBusy ? "Sincronizando…" : "Traer lote desde Vacantes"}
            </button>
            <button
              onClick={() => void downloadSocials("json")}
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              title="Descargar redes sociales en JSON para social-harness"
            >
              Redes JSON
            </button>
            <button
              onClick={() => void downloadSocials("csv")}
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              title="Descargar redes sociales en CSV para social-harness"
            >
              Redes CSV
            </button>
            <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2">
              <div className="text-zinc-500">Cupo diario</div>
              <div className="text-sm font-bold text-zinc-900">
                {stats.sentToday} / {stats.dailySendLimit}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2">
              <div className="text-zinc-500">Por revisar</div>
              <div className="text-sm font-bold text-amber-600">
                {pendingCount}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2">
              <div className="text-zinc-500">Empresas</div>
              <div className="text-sm font-bold text-sky-600">
                {stats.totalCompanies}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tabs: termina en Local Colombia */}
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-2">
        {[
          { id: "queue" as Tab, label: `Cola de revisión (${pendingCount})` },
          { id: "companies" as Tab, label: "Empresas & Contactos" },
          { id: "radar" as Tab, label: "Radar & Fuentes" },
          { id: "local_colombia" as Tab, label: "Local Colombia" },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              tab === item.id
                ? item.id === "local_colombia"
                  ? "bg-amber-500 text-white"
                  : "bg-emerald-600 text-white"
                : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {message}
        </div>
      )}

      {loading && (
        <div className="py-10 text-center text-sm text-zinc-400">
          Cargando outreach…
        </div>
      )}

      {/* ─── TAB 1: COLA DE REVISIÓN ────────────────────────────────────────── */}
      {!loading && tab === "queue" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                "pending_review",
                "approved",
                "sent",
                "rejected",
              ] as OutreachApprovalStatus[]
            ).map((status) => (
              <button
                key={status}
                onClick={() => setDraftStatusFilter(status)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  draftStatusFilter === status
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                }`}
              >
                {APPROVAL_LABELS[status]} ({stats?.draftsByStatus?.[status] ?? 0})
              </button>
            ))}
          </div>

          {drafts.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 bg-white py-10 text-center text-sm text-zinc-500">
              No hay borradores en estado{" "}
              <span className="font-medium text-zinc-800">
                {APPROVAL_LABELS[draftStatusFilter]}
              </span>
              . Carga dominios en <strong>Radar & Fuentes</strong> o en{" "}
              <strong>Local Colombia</strong>.
            </div>
          ) : (
            <div className="grid gap-4">
              {drafts.map((draft) => {
                const draftEdit = getEdit(draft);
                const words = countWords(draftEdit.bodyText);
                const overLimit = words >= 140;
                const isPending = draft.approvalStatus === "pending_review";
                const isApproved = draft.approvalStatus === "approved";
                const isSent = draft.approvalStatus === "sent";

                return (
                  <div
                    key={draft.id}
                    className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-zinc-900">
                            {draft.company.companyName}
                          </h3>
                          <ScoreChip score={draft.company.fitScore} />
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${APPROVAL_BADGE[draft.approvalStatus]}`}
                          >
                            {APPROVAL_LABELS[draft.approvalStatus]}
                          </span>
                          <span className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-700">
                            {SEGMENT_LABELS[draft.company.segment] ??
                              draft.company.segment}
                          </span>
                          <span className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] uppercase text-zinc-500">
                            {draft.language} · paso {draft.sequenceStep}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          {draft.company.domain}
                          {draft.company.contactName
                            ? ` · ${draft.company.contactName}`
                            : ""}
                          {draft.company.contactRole
                            ? ` (${draft.company.contactRole})`
                            : ""}
                          {draft.company.contactEmail
                            ? ` · ${draft.company.contactEmail}`
                            : " · sin correo registrado"}
                          {draft.recommendedCvVariant
                            ? ` · CV: ${draft.recommendedCvVariant}`
                            : ""}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          overLimit ? "text-red-600" : "text-zinc-500"
                        }`}
                      >
                        {words} / 139 palabras
                      </span>
                    </div>

                    {draft.company.evidenceHooks?.length > 0 && (
                      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs">
                        <div className="mb-1 font-medium text-zinc-600">
                          Evidence hooks (verificables)
                        </div>
                        {draft.company.evidenceHooks.map((h, idx) => (
                          <div key={idx} className="text-zinc-700">
                            • {h.fact}{" "}
                            <a
                              href={h.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-emerald-700 hover:underline"
                            >
                              [fuente]
                            </a>
                          </div>
                        ))}
                      </div>
                    )}

                    {draft.company.honestGaps?.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                        <span className="font-medium">Honest gaps: </span>
                        {draft.company.honestGaps.map((g) => g.skill).join(", ")}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
                      <span className="font-medium text-zinc-600">Correo:</span>
                      <input
                        type="email"
                        placeholder="talento@empresa.com"
                        value={
                          contactEdits[draft.company.id] ??
                          draft.company.contactEmail ??
                          ""
                        }
                        onChange={(e) =>
                          setContactEdits((prev) => ({
                            ...prev,
                            [draft.company.id]: e.target.value,
                          }))
                        }
                        className="min-w-[220px] flex-1 rounded border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-800"
                      />
                      <button
                        type="button"
                        disabled={busyId === draft.company.id}
                        onClick={() =>
                          runAction(
                            draft.company.id,
                            () =>
                              cvApi.post(
                                `/outreach/companies/${draft.company.id}/find-email`,
                                {},
                              ),
                            `Búsqueda automática de correo completada para ${draft.company.companyName}.`,
                          )
                        }
                        className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                        title="Buscar correo en contacto, política de datos (Ley 1581) y Serper"
                      >
                        Buscar correo
                      </button>
                      <button
                        type="button"
                        disabled={busyId === draft.company.id}
                        onClick={() =>
                          runAction(
                            draft.company.id,
                            () =>
                              cvApi.patch(
                                `/outreach/companies/${draft.company.id}/contact`,
                                {
                                  contactEmail:
                                    contactEdits[draft.company.id] ??
                                    draft.company.contactEmail ??
                                    "",
                                },
                              ),
                            `Correo guardado para ${draft.company.companyName}.`,
                          )
                        }
                        className="rounded border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                      >
                        Guardar correo
                      </button>
                    </div>

                    <div className="space-y-2">
                      <input
                        type="text"
                        disabled={!isPending}
                        value={draftEdit.subject}
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [draft.id]: { ...draftEdit, subject: e.target.value },
                          }))
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 disabled:bg-zinc-50 disabled:text-zinc-500"
                      />
                      <textarea
                        rows={7}
                        disabled={!isPending}
                        value={draftEdit.bodyText}
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [draft.id]: { ...draftEdit, bodyText: e.target.value },
                          }))
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs leading-relaxed text-zinc-800 disabled:bg-zinc-50 disabled:text-zinc-500"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openInGmail(
                            contactEdits[draft.company.id] ??
                              draft.company.contactEmail ??
                              "",
                            draftEdit.subject,
                            draftEdit.bodyText,
                          )
                        }
                        className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
                        title="Abrir Gmail con destinatario, asunto y cuerpo listos para enviar"
                      >
                        Abrir en Gmail ↗
                      </button>
                      {isPending && (
                        <>
                          <button
                            type="button"
                            onClick={() => copyExternalAiPrompt(draft)}
                            className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 hover:bg-violet-100"
                            title="Copiar contexto + prompt listo para pegar en ChatGPT/Gemini gratis"
                          >
                            Copiar prompt para ChatGPT
                          </button>
                          <button
                            disabled={busyId === draft.id || overLimit}
                            onClick={() =>
                              runAction(
                                draft.id,
                                () =>
                                  cvApi.post(
                                    `/outreach/drafts/${draft.id}/approve`,
                                    {
                                      subject: draftEdit.subject,
                                      bodyText: draftEdit.bodyText,
                                    },
                                  ),
                                `Borrador aprobado para ${draft.company.companyName}.`,
                              )
                            }
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            Aprobar borrador
                          </button>
                          <button
                            disabled={busyId === draft.id}
                            onClick={() =>
                              runAction(
                                draft.id,
                                () =>
                                  cvApi.post(
                                    `/outreach/drafts/${draft.id}/reject`,
                                    {},
                                  ),
                                `Borrador rechazado para ${draft.company.companyName}.`,
                              )
                            }
                            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            Rechazar
                          </button>
                        </>
                      )}
                      {isApproved && (
                        <button
                          disabled={busyId === draft.id}
                          onClick={() =>
                            runAction(
                              draft.id,
                              () =>
                                cvApi.post(
                                  `/outreach/drafts/${draft.id}/mark-sent`,
                                  {
                                    notes: "Envío manual confirmado desde dashboard",
                                  },
                                ),
                              `Marcado como enviado para ${draft.company.companyName}.`,
                            )
                          }
                          className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                        >
                          Marcar enviado (manual)
                        </button>
                      )}
                      {isSent && (
                        <>
                          {(
                            [
                              ["replied_positive", "Respondió positivo"],
                              ["replied_later", "Respondió luego"],
                              ["no_fit", "No fit"],
                              ["bounce", "Rebote"],
                            ] as Array<[OutreachEventType, string]>
                          ).map(([eventType, label]) => (
                            <button
                              key={eventType}
                              disabled={busyId === draft.id}
                              onClick={() =>
                                runAction(
                                  draft.id,
                                  () =>
                                    cvApi.post(
                                      `/outreach/drafts/${draft.id}/events`,
                                      { eventType },
                                    ),
                                  `Evento "${label}" registrado.`,
                                )
                              }
                              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-100"
                            >
                              {label}
                            </button>
                          ))}
                          {draft.sequenceStep === 1 && (
                            <button
                              disabled={busyId === draft.id}
                              onClick={() =>
                                runAction(
                                  draft.id,
                                  () =>
                                    cvApi.post(
                                      `/outreach/drafts/${draft.id}/follow-up`,
                                      {},
                                    ),
                                  "Follow-up creado en pending_review.",
                                )
                              }
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs text-amber-800 hover:bg-amber-100"
                            >
                              Generar follow-up
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 2: EMPRESAS & CONTACTOS ────────────────────────────────────── */}
      {!loading && tab === "companies" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <select
              value={companyStatusFilter}
              onChange={(e) => setCompanyStatusFilter(e.target.value)}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-800"
            >
              <option value="">Todos los estados</option>
              {(Object.keys(COMPANY_STATUS_LABELS) as OutreachCompanyStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {COMPANY_STATUS_LABELS[st]}
                  </option>
                ),
              )}
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Empresa</th>
                  <th className="px-4 py-3">Segmento</th>
                  <th className="px-4 py-3">Región</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Contacto</th>
                  <th className="px-4 py-3">Redes</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Stack</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {companies.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-8 text-center text-zinc-400"
                    >
                      Aún no hay empresas registradas.
                    </td>
                  </tr>
                ) : (
                  companies.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-50">
                      <td className="px-4 py-3">
                        <a
                          href={c.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-zinc-900 hover:text-emerald-700"
                        >
                          {c.companyName}
                        </a>
                        <div className="text-xs text-zinc-500">{c.domain}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-700">
                        {SEGMENT_LABELS[c.segment] ?? c.segment}
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {c.countryRegion ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <ScoreChip score={c.fitScore} />
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-700">
                        {c.contactEmail ?? c.contactName ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <SocialBadges links={c.socialLinks} />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${COMPANY_BADGE[c.status]}`}
                        >
                          {COMPANY_STATUS_LABELS[c.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {(c.detectedStack ?? []).slice(0, 4).join(", ") || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── TAB 3: RADAR & FUENTES (GLOBAL) ────────────────────────────────── */}
      {!loading && tab === "radar" && (
        <div className="space-y-5">
          <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
            <h2 className="text-base font-semibold text-zinc-900">
              Cargar dominios globales (YC, Clutch, Nearshore, B2B AI)
            </h2>
            <p className="text-xs text-zinc-500">
              Un dominio por línea. Formato opcional:{" "}
              <code className="rounded bg-zinc-100 px-1 text-zinc-800">
                dominio.com,correo@dominio.com,Nombre,Región
              </code>
              . Lee automáticamente el HTML (<code>fetchWebsite: true</code>) y
              deduplica por 90 días.
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              <select
                value={globalSegment}
                onChange={(e) =>
                  setGlobalSegment(e.target.value as OutreachSegment)
                }
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800"
              >
                <option value="ai_startup">AI Startup</option>
                <option value="nearshore_studio">Nearshore Studio</option>
                <option value="b2b_saas">B2B SaaS</option>
                <option value="industrial_ai">Industrial AI</option>
              </select>
              <select
                value={globalLang}
                onChange={(e) => setGlobalLang(e.target.value as OutreachLanguage)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800"
              >
                <option value="en">Inglés (EN)</option>
                <option value="es">Español (ES)</option>
              </select>
              <input
                type="text"
                value={globalSourceQuery}
                onChange={(e) => setGlobalSourceQuery(e.target.value)}
                placeholder="Etiqueta de fuente (ej. yc_w26)"
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800"
              />
            </div>
            <textarea
              rows={5}
              value={globalText}
              onChange={(e) => setGlobalText(e.target.value)}
              placeholder={
                "ejemplo-ai.com,cto@ejemplo-ai.com,Alex,US\nstudio-nearshore.io"
              }
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-800"
            />
            <button
              disabled={discoverBusy}
              onClick={() =>
                submitDiscover(
                  globalText,
                  {
                    segment: globalSegment,
                    language: globalLang,
                    sourceQuery: globalSourceQuery || "global_radar",
                  },
                  () => setGlobalText(""),
                )
              }
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {discoverBusy
                ? "Escaneando y perfilando…"
                : "Descubrir y generar borradores"}
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {globalSources.map((src) => (
              <div
                key={src.id}
                className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-zinc-900 hover:text-emerald-700"
                  >
                    {src.label} ↗
                  </a>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-[10px] uppercase text-zinc-600">
                    {SEGMENT_LABELS[src.defaultSegment]}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">{src.description}</p>
                <div className="space-y-1 pt-1">
                  {src.sampleQueries.map((q) => (
                    <button
                      key={q}
                      onClick={() => copyText(q)}
                      className="block w-full rounded border border-zinc-200 bg-zinc-50 px-2 py-1 text-left font-mono text-[11px] text-zinc-700 hover:border-emerald-400"
                      title="Clic para copiar query"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {stats && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4">
                <h3 className="text-sm font-semibold text-zinc-800">
                  Tasa de respuesta por segmento
                </h3>
                {Object.keys(stats.bySegment).length === 0 ? (
                  <p className="text-xs text-zinc-400">Sin envíos aún.</p>
                ) : (
                  <div className="space-y-1 text-xs">
                    {Object.entries(stats.bySegment).map(([seg, val]) => (
                      <div
                        key={seg}
                        className="flex justify-between text-zinc-700"
                      >
                        <span>
                          {SEGMENT_LABELS[seg as OutreachSegment] ?? seg}
                        </span>
                        <span>
                          {val.replied}/{val.sent} ({val.replyRate}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4">
                <h3 className="text-sm font-semibold text-zinc-800">
                  Tasa de respuesta por idioma
                </h3>
                {Object.keys(stats.byLanguage).length === 0 ? (
                  <p className="text-xs text-zinc-400">Sin envíos aún.</p>
                ) : (
                  <div className="space-y-1 text-xs">
                    {Object.entries(stats.byLanguage).map(([lang, val]) => (
                      <div
                        key={lang}
                        className="flex justify-between text-zinc-700"
                      >
                        <span className="uppercase">{lang}</span>
                        <span>
                          {val.replied}/{val.sent} ({val.replyRate}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 4: LOCAL COLOMBIA ──────────────────────────────────────────── */}
      {!loading && tab === "local_colombia" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <div>
              <h2 className="text-lg font-semibold text-amber-900">
                Local Colombia
              </h2>
              <p className="text-xs text-amber-800">
                Radar centralizado para empresas B2B, fintechs, agencias y
                startups de IA en Colombia (español por defecto, zona horaria{" "}
                <code>America/Bogota</code>).
              </p>
            </div>
            <div className="flex gap-2 text-xs">
              <div className="rounded-xl border border-amber-200 bg-white px-3 py-2">
                <div className="text-zinc-500">Empresas CO</div>
                <div className="text-sm font-bold text-zinc-900">
                  {localCompanies.length}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white px-3 py-2">
                <div className="text-zinc-500">Por revisar</div>
                <div className="text-sm font-bold text-amber-600">
                  {colPending}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white px-3 py-2">
                <div className="text-zinc-500">Enviados</div>
                <div className="text-sm font-bold text-sky-600">{colSent}</div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white px-3 py-2">
                <div className="text-zinc-500">Respuestas</div>
                <div className="text-sm font-bold text-emerald-600">
                  {colReplied}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
            <h3 className="text-base font-semibold text-zinc-900">
              Cargar empresas de Colombia
            </h3>
            <p className="text-xs text-zinc-500">
              Se guardan automáticamente con{" "}
              <code className="rounded bg-amber-50 px-1 text-amber-800">
                segment = local_colombia
              </code>{" "}
              y{" "}
              <code className="rounded bg-amber-50 px-1 text-amber-800">
                language = es
              </code>
              . Formato opcional:{" "}
              <code className="rounded bg-zinc-100 px-1 text-zinc-800">
                empresa.com.co,correo@empresa.com.co,Contacto,Ciudad
              </code>
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              <select
                value={colCity}
                onChange={(e) => setColCity(e.target.value)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800"
              >
                {COLOMBIA_CITIES.map((city) => (
                  <option key={city} value={`${city}, Colombia`}>
                    {city}
                  </option>
                ))}
                <option value="Colombia">Otra ciudad / Remoto Colombia</option>
              </select>
              <input
                type="text"
                value={colSourceQuery}
                onChange={(e) => setColSourceQuery(e.target.value)}
                placeholder="Fuente (ej. ruta_n, colombia_fintech)"
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800"
              />
            </div>
            <textarea
              rows={4}
              value={colText}
              onChange={(e) => setColText(e.target.value)}
              placeholder={
                "ejemplo.com.co,cto@ejemplo.com.co,María,Medellín\nstartup-ia.co"
              }
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-800"
            />
            <button
              disabled={discoverBusy}
              onClick={() =>
                submitDiscover(
                  colText,
                  {
                    segment: "local_colombia",
                    language: "es",
                    countryRegion: colCity,
                    sourceQuery: colSourceQuery || "local_colombia",
                  },
                  () => setColText(""),
                )
              }
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50"
            >
              {discoverBusy
                ? "Escaneando empresas CO…"
                : "Agregar al radar Local Colombia"}
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {colombiaSources.map((src) => (
              <div
                key={src.id}
                className="space-y-2 rounded-xl border border-amber-200 bg-white p-4"
              >
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-amber-800 hover:underline"
                >
                  {src.label} ↗
                </a>
                <p className="text-xs text-zinc-500">{src.description}</p>
                <div className="space-y-1 pt-1">
                  {src.sampleQueries.map((q) => (
                    <button
                      key={q}
                      onClick={() => copyText(q)}
                      className="block w-full rounded border border-amber-100 bg-amber-50/40 px-2 py-1 text-left font-mono text-[11px] text-zinc-700 hover:border-amber-400"
                      title="Clic para copiar query"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-semibold text-zinc-800">
              Pipeline Local Colombia ({localCompanies.length})
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-xs text-zinc-500">
                <tr>
                  <th className="px-4 py-3">Empresa</th>
                  <th className="px-4 py-3">Ciudad / Región</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Contacto</th>
                  <th className="px-4 py-3">Redes</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Stack</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {localCompanies.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-zinc-400"
                    >
                      Aún no hay empresas de Local Colombia cargadas.
                    </td>
                  </tr>
                ) : (
                  localCompanies.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-50">
                      <td className="px-4 py-3">
                        <a
                          href={c.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-zinc-900 hover:text-amber-700"
                        >
                          {c.companyName}
                        </a>
                        <div className="text-xs text-zinc-500">{c.domain}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {c.countryRegion ?? "Colombia"}
                      </td>
                      <td className="px-4 py-3">
                        <ScoreChip score={c.fitScore} />
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-700">
                        {c.contactEmail ?? c.contactName ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <SocialBadges links={c.socialLinks} />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${COMPANY_BADGE[c.status]}`}
                        >
                          {COMPANY_STATUS_LABELS[c.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {(c.detectedStack ?? []).slice(0, 4).join(", ") || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
