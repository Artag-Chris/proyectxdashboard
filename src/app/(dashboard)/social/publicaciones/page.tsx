"use client";

import { useState } from "react";
import { socialApi } from "@/lib/social-api";
import type {
  ContentPiece,
  Profile,
  QualitativeSignal,
  SocialPublication,
  StrategyDigest,
} from "@/lib/social-types";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorBox,
  Field,
  Input,
  Loading,
  ProfilePicker,
  SectionTitle,
  Select,
  Textarea,
  compact,
  fmtDate,
  useActiveProfile,
} from "@/lib/social-ui";
import { usePoll } from "@/lib/usePoll";

const SIGNAL_TYPE_LABEL: Record<string, string> = {
  job_leadership_offer: "Oferta liderazgo / rol",
  consulting_inquiry: "Consulta consultoría",
  ceo_question: "Pregunta de CEO",
  peer_technical_discussion: "Discusión técnica",
  other: "Otra señal",
};

const SIGNAL_STATUS_TONE: Record<string, "zinc" | "emerald" | "amber" | "blue" | "violet"> = {
  open: "amber",
  replied: "blue",
  in_conversation: "violet",
  closed: "emerald",
};

export default function SocialPublicationsPage() {
  const { data: profiles } = usePoll<Profile[]>(() => socialApi.get("/profiles"), 60000);
  const { profileId, select } = useActiveProfile(profiles ?? []);

  const { data: pieces, reload: reloadPieces } = usePoll<ContentPiece[]>(
    () => (profileId ? socialApi.get(`/profiles/${profileId}/pieces`) : Promise.resolve([])),
    30000,
    [profileId],
  );
  const { data: publications, reload: reloadPubs } = usePoll<SocialPublication[]>(
    () => (profileId ? socialApi.get(`/profiles/${profileId}/publications`) : Promise.resolve([])),
    30000,
    [profileId],
  );
  const { data: signals, reload: reloadSignals } = usePoll<QualitativeSignal[]>(
    () => (profileId ? socialApi.get(`/profiles/${profileId}/qualitative-signals`) : Promise.resolve([])),
    30000,
    [profileId],
  );
  const { data: digest, reload: reloadDigest } = usePoll<StrategyDigest | null>(
    () => (profileId ? socialApi.get(`/profiles/${profileId}/strategy-digest`) : Promise.resolve(null)),
    30000,
    [profileId],
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Formulario de pieza madre
  const [pieceForm, setPieceForm] = useState({
    slug: "",
    title: "",
    pillar: "ai_finops",
    funnelStage: "authority",
    engineeringNoteUrlEn: "",
    engineeringNoteUrlEs: "",
    originTrigger: "",
  });

  // Formulario de publicación
  const [pubForm, setPubForm] = useState({
    contentPieceId: "",
    platform: "LINKEDIN",
    language: "en",
    format: "VIDEO",
    publishedAt: new Date().toISOString().slice(0, 10),
    postUrl: "",
    hookLine: "",
    utmCampaign: "",
    externalProjectUrl: "",
  });

  // Snapshot rápido por publicación (Instagram / LinkedIn)
  const [snapPubId, setSnapPubId] = useState<string | null>(null);
  const [snapForm, setSnapForm] = useState({
    snapshotDate: new Date().toISOString().slice(0, 10),
    windowLabel: "7d",
    impressions: "",
    uniqueReach: "",
    likesReactions: "",
    commentsCount: "",
    sharesReposts: "",
    savesCount: "",
    followsFromPost: "",
  });

  // Formulario de señal cualitativa B2B
  const [sigForm, setSigForm] = useState({
    signalDate: new Date().toISOString().slice(0, 10),
    channel: "linkedin_dm",
    signalType: "ceo_question",
    actorName: "",
    actorRoleCompany: "",
    contentPieceId: "",
    engineeringNoteSlug: "",
    rawExcerpt: "",
  });

  async function run(call: () => Promise<unknown>, okMsg: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await call();
      setMessage(okMsg);
      reloadPieces();
      reloadPubs();
      reloadSignals();
      reloadDigest();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function copyDigest() {
    if (!digest) return;
    await navigator.clipboard.writeText(JSON.stringify(digest, null, 2));
    setMessage("Strategy Digest copiado al portapapeles (listo para pegar en tu agente).");
  }

  if (!profiles) return <Loading />;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Publicaciones, Memoria y ROI B2B</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Histórico persistente de piezas madre (EN/ES), publicaciones reales, snapshots de engagement y
            señales cualitativas (DMs, comentarios técnicos, correos entrantes). Alimenta los prompts del
            harness automáticamente.
          </p>
        </div>
        <Button variant="secondary" disabled={!digest} onClick={copyDigest}>
          Copiar Strategy Digest (JSON)
        </Button>
      </div>

      <div className="mt-4">
        <ProfilePicker profiles={profiles} value={profileId} onChange={select} />
      </div>

      <ErrorBox message={error} />
      {message && <p className="mt-2 text-sm text-emerald-700">{message}</p>}

      {/* Resumen de adaptaciones cruzadas pendientes EN <-> ES */}
      {digest && digest.pending_cross_adaptations.length > 0 && (
        <Card className="mt-4 border-amber-200 bg-amber-50/40">
          <SectionTitle hint="piezas publicadas en un idioma que faltan en el otro">
            Adaptaciones pendientes (EN ↔ ES)
          </SectionTitle>
          <ul className="space-y-1.5 text-sm">
            {digest.pending_cross_adaptations.map((item) => (
              <li key={item.piece_id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{item.title}</strong> ({item.pillar})
                </span>
                <span className="flex gap-1.5">
                  <Badge tone="emerald">Existe: {item.existing_languages.join(", ").toUpperCase()}</Badge>
                  <Badge tone="amber">Falta: {item.missing_languages.join(", ").toUpperCase()}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Piezas madre y Publicaciones */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle hint={`${(publications ?? []).length} registradas`}>
            Publicaciones registradas
          </SectionTitle>
          {(publications ?? []).length === 0 ? (
            <Empty>Todavía no hay publicaciones cargadas. Registrá una abajo o subí un .xlsx/.pdf en Métricas.</Empty>
          ) : (
            <ul className="space-y-3">
              {(publications ?? []).map((pub) => {
                const snap = pub.snapshots?.[0];
                return (
                  <li key={pub.id} className="border-b border-zinc-100 pb-3 last:border-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="zinc">{pub.platform}</Badge>
                        <Badge tone="blue">{pub.language.toUpperCase()}</Badge>
                        <Badge tone="zinc">{pub.format}</Badge>
                        {pub.contentPiece && <Badge tone="violet">{pub.contentPiece.pillar}</Badge>}
                      </span>
                      <span className="text-xs text-zinc-400">
                        {pub.publishedAt ? fmtDate(pub.publishedAt) : "sin fecha"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-zinc-800">{pub.hookLine}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                      {snap ? (
                        <span>
                          Último corte ({fmtDate(snap.snapshotDate)}): {compact(snap.impressions)} imp ·{" "}
                          {snap.likesReactions} likes · {snap.savesCount ?? 0} saves · {snap.engagementRate}% ER
                        </span>
                      ) : (
                        <span>Sin snapshots todavía</span>
                      )}
                      {pub.postUrl && (
                        <a
                          href={pub.postUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 underline"
                        >
                          Ver post
                        </a>
                      )}
                      {pub.externalProjectUrl && (
                        <a
                          href={pub.externalProjectUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-zinc-600 underline"
                        >
                          Proyecto Canva/InVideo
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setSnapPubId(snapPubId === pub.id ? null : pub.id)}
                        className="text-emerald-700 underline"
                      >
                        {snapPubId === pub.id ? "Cerrar corte" : "+ Cargar métricas"}
                      </button>
                    </div>

                    {snapPubId === pub.id && (
                      <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <Field label="Fecha corte">
                            <Input
                              type="date"
                              value={snapForm.snapshotDate}
                              onChange={(e) => setSnapForm({ ...snapForm, snapshotDate: e.target.value })}
                            />
                          </Field>
                          <Field label="Impresiones">
                            <Input
                              inputMode="numeric"
                              value={snapForm.impressions}
                              onChange={(e) => setSnapForm({ ...snapForm, impressions: e.target.value })}
                            />
                          </Field>
                          <Field label="Alcance">
                            <Input
                              inputMode="numeric"
                              value={snapForm.uniqueReach}
                              onChange={(e) => setSnapForm({ ...snapForm, uniqueReach: e.target.value })}
                            />
                          </Field>
                          <Field label="Likes">
                            <Input
                              inputMode="numeric"
                              value={snapForm.likesReactions}
                              onChange={(e) => setSnapForm({ ...snapForm, likesReactions: e.target.value })}
                            />
                          </Field>
                          <Field label="Comentarios">
                            <Input
                              inputMode="numeric"
                              value={snapForm.commentsCount}
                              onChange={(e) => setSnapForm({ ...snapForm, commentsCount: e.target.value })}
                            />
                          </Field>
                          <Field label="Compartidos">
                            <Input
                              inputMode="numeric"
                              value={snapForm.sharesReposts}
                              onChange={(e) => setSnapForm({ ...snapForm, sharesReposts: e.target.value })}
                            />
                          </Field>
                          <Field label="Guardados (Saves)">
                            <Input
                              inputMode="numeric"
                              value={snapForm.savesCount}
                              onChange={(e) => setSnapForm({ ...snapForm, savesCount: e.target.value })}
                            />
                          </Field>
                          <Field label="Follows">
                            <Input
                              inputMode="numeric"
                              value={snapForm.followsFromPost}
                              onChange={(e) => setSnapForm({ ...snapForm, followsFromPost: e.target.value })}
                            />
                          </Field>
                        </div>
                        <div className="mt-2">
                          <Button
                            disabled={busy}
                            onClick={() =>
                              run(
                                () =>
                                  socialApi.post(`/profiles/${profileId}/publications/${pub.id}/snapshots`, {
                                    snapshotDate: snapForm.snapshotDate,
                                    windowLabel: snapForm.windowLabel,
                                    impressions: Number(snapForm.impressions) || 0,
                                    ...(snapForm.uniqueReach ? { uniqueReach: Number(snapForm.uniqueReach) } : {}),
                                    likesReactions: Number(snapForm.likesReactions) || 0,
                                    commentsCount: Number(snapForm.commentsCount) || 0,
                                    sharesReposts: Number(snapForm.sharesReposts) || 0,
                                    ...(snapForm.savesCount ? { savesCount: Number(snapForm.savesCount) } : {}),
                                    ...(snapForm.followsFromPost
                                      ? { followsFromPost: Number(snapForm.followsFromPost) }
                                      : {}),
                                  }),
                                "Snapshot de publicación guardado (actualiza sin duplicar si la fecha ya existía).",
                              )
                            }
                          >
                            Guardar corte
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Señales Cualitativas / ROI B2B */}
        <Card>
          <SectionTitle hint="DMs de CEOs, comentarios técnicos y leads entrantes">
            Señales cualitativas y ROI B2B
          </SectionTitle>
          {(signals ?? []).length === 0 ? (
            <Empty>Sin señales cualitativas registradas todavía.</Empty>
          ) : (
            <ul className="space-y-3">
              {(signals ?? []).map((sig) => (
                <li key={sig.id} className="border-b border-zinc-100 pb-3 last:border-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">
                      {sig.actorName}
                      {sig.actorRoleCompany && (
                        <span className="font-normal text-zinc-500"> · {sig.actorRoleCompany}</span>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Badge tone="zinc">{SIGNAL_TYPE_LABEL[sig.signalType] ?? sig.signalType}</Badge>
                      <Badge tone={SIGNAL_STATUS_TONE[sig.status] ?? "zinc"}>{sig.status}</Badge>
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-600">{sig.rawExcerpt}</p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>
                      {fmtDate(sig.signalDate)} · {sig.channel}
                      {sig.contentPiece ? ` · Pieza: ${sig.contentPiece.title}` : ""}
                      {sig.engineeringNoteSlug ? ` · Nota: ${sig.engineeringNoteSlug}` : ""}
                    </span>
                    <Select
                      value={sig.status}
                      onChange={(e) =>
                        run(
                          () =>
                            socialApi.patch(`/profiles/${profileId}/qualitative-signals/${sig.id}`, {
                              status: e.target.value,
                            }),
                          "Estado de señal actualizado.",
                        )
                      }
                      className="w-auto py-1 text-xs"
                    >
                      <option value="open">open</option>
                      <option value="replied">replied</option>
                      <option value="in_conversation">in_conversation</option>
                      <option value="closed">closed</option>
                    </Select>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Formularios de carga rápida */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <SectionTitle hint="agrupa EN + ES + notas SEO">Nueva pieza madre</SectionTitle>
          <div className="space-y-2">
            <Field label="Slug (id único)">
              <Input
                placeholder="2026-12-semantic-caching"
                value={pieceForm.slug}
                onChange={(e) => setPieceForm({ ...pieceForm, slug: e.target.value })}
              />
            </Field>
            <Field label="Título">
              <Input
                placeholder="Semantic Caching en Producción"
                value={pieceForm.title}
                onChange={(e) => setPieceForm({ ...pieceForm, title: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Pilar">
                <Input
                  value={pieceForm.pillar}
                  onChange={(e) => setPieceForm({ ...pieceForm, pillar: e.target.value })}
                />
              </Field>
              <Field label="Embudo">
                <Select
                  value={pieceForm.funnelStage}
                  onChange={(e) => setPieceForm({ ...pieceForm, funnelStage: e.target.value })}
                >
                  <option value="awareness">awareness</option>
                  <option value="authority">authority</option>
                  <option value="consideration">consideration</option>
                </Select>
              </Field>
            </div>
            <Field label="Nota web EN (opcional)">
              <Input
                placeholder="https://artagdev.com.co/engineering-notes/..."
                value={pieceForm.engineeringNoteUrlEn}
                onChange={(e) => setPieceForm({ ...pieceForm, engineeringNoteUrlEn: e.target.value })}
              />
            </Field>
            <Field label="Nota web ES (opcional)">
              <Input
                placeholder="https://artagdev.com.co/es/notas-ingenieria/..."
                value={pieceForm.engineeringNoteUrlEs}
                onChange={(e) => setPieceForm({ ...pieceForm, engineeringNoteUrlEs: e.target.value })}
              />
            </Field>
            <Button
              disabled={busy || !profileId || !pieceForm.slug.trim() || !pieceForm.title.trim()}
              onClick={() =>
                run(
                  () =>
                    socialApi.post(`/profiles/${profileId}/pieces`, {
                      slug: pieceForm.slug.trim(),
                      title: pieceForm.title.trim(),
                      pillar: pieceForm.pillar.trim() || "general",
                      funnelStage: pieceForm.funnelStage,
                      ...(pieceForm.engineeringNoteUrlEn.trim()
                        ? { engineeringNoteUrlEn: pieceForm.engineeringNoteUrlEn.trim() }
                        : {}),
                      ...(pieceForm.engineeringNoteUrlEs.trim()
                        ? { engineeringNoteUrlEs: pieceForm.engineeringNoteUrlEs.trim() }
                        : {}),
                    }),
                  "Pieza madre guardada.",
                )
              }
            >
              Guardar pieza
            </Button>
          </div>
        </Card>

        <Card>
          <SectionTitle hint="post concreto en LinkedIn / Instagram">Registrar publicación</SectionTitle>
          <div className="space-y-2">
            <Field label="Pieza madre (opcional)">
              <Select
                value={pubForm.contentPieceId}
                onChange={(e) => setPubForm({ ...pubForm, contentPieceId: e.target.value })}
              >
                <option value="">— Sin vincular —</option>
                {(pieces ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Red">
                <Select
                  value={pubForm.platform}
                  onChange={(e) => setPubForm({ ...pubForm, platform: e.target.value })}
                >
                  <option value="LINKEDIN">LinkedIn</option>
                  <option value="INSTAGRAM">Instagram</option>
                  <option value="YOUTUBE">YouTube</option>
                  <option value="TIKTOK">TikTok</option>
                </Select>
              </Field>
              <Field label="Idioma">
                <Select
                  value={pubForm.language}
                  onChange={(e) => setPubForm({ ...pubForm, language: e.target.value })}
                >
                  <option value="en">EN</option>
                  <option value="es">ES</option>
                </Select>
              </Field>
              <Field label="Formato">
                <Input
                  value={pubForm.format}
                  onChange={(e) => setPubForm({ ...pubForm, format: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Hook / primera línea">
              <Input
                placeholder="Semantic Caching in Production with pgvector + Redis..."
                value={pubForm.hookLine}
                onChange={(e) => setPubForm({ ...pubForm, hookLine: e.target.value })}
              />
            </Field>
            <Field label="URL del post (opcional)">
              <Input
                placeholder="https://www.linkedin.com/feed/update/..."
                value={pubForm.postUrl}
                onChange={(e) => setPubForm({ ...pubForm, postUrl: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Fecha">
                <Input
                  type="date"
                  value={pubForm.publishedAt}
                  onChange={(e) => setPubForm({ ...pubForm, publishedAt: e.target.value })}
                />
              </Field>
              <Field label="UTM Campaign">
                <Input
                  placeholder="semantic_cache_dec09"
                  value={pubForm.utmCampaign}
                  onChange={(e) => setPubForm({ ...pubForm, utmCampaign: e.target.value })}
                />
              </Field>
            </div>
            <Button
              disabled={busy || !profileId || pubForm.hookLine.trim().length < 2}
              onClick={() =>
                run(
                  () =>
                    socialApi.post(`/profiles/${profileId}/publications`, {
                      ...(pubForm.contentPieceId ? { contentPieceId: pubForm.contentPieceId } : {}),
                      platform: pubForm.platform,
                      language: pubForm.language,
                      format: pubForm.format.trim() || "POST",
                      publishedAt: pubForm.publishedAt || undefined,
                      ...(pubForm.postUrl.trim() ? { postUrl: pubForm.postUrl.trim() } : {}),
                      hookLine: pubForm.hookLine.trim(),
                      ...(pubForm.utmCampaign.trim() ? { utmCampaign: pubForm.utmCampaign.trim() } : {}),
                    }),
                  "Publicación registrada.",
                )
              }
            >
              Guardar publicación
            </Button>
          </div>
        </Card>

        <Card>
          <SectionTitle hint="DMs, comentarios clave, emails B2B">Registrar señal cualitativa</SectionTitle>
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Canal">
                <Select
                  value={sigForm.channel}
                  onChange={(e) => setSigForm({ ...sigForm, channel: e.target.value })}
                >
                  <option value="linkedin_dm">LinkedIn DM</option>
                  <option value="linkedin_comment">Comentario LinkedIn</option>
                  <option value="email_inbound">Email entrante</option>
                  <option value="instagram_dm">Instagram DM</option>
                  <option value="other">Otro</option>
                </Select>
              </Field>
              <Field label="Tipo">
                <Select
                  value={sigForm.signalType}
                  onChange={(e) => setSigForm({ ...sigForm, signalType: e.target.value })}
                >
                  <option value="ceo_question">Pregunta de CEO</option>
                  <option value="job_leadership_offer">Oferta liderazgo / rol</option>
                  <option value="consulting_inquiry">Consultoría</option>
                  <option value="peer_technical_discussion">Discusión técnica</option>
                  <option value="other">Otro</option>
                </Select>
              </Field>
            </div>
            <Field label="Actor">
              <Input
                placeholder="Bernardo Medina"
                value={sigForm.actorName}
                onChange={(e) => setSigForm({ ...sigForm, actorName: e.target.value })}
              />
            </Field>
            <Field label="Cargo / Empresa">
              <Input
                placeholder="CEO @ Orinoco Energy Solutions"
                value={sigForm.actorRoleCompany}
                onChange={(e) => setSigForm({ ...sigForm, actorRoleCompany: e.target.value })}
              />
            </Field>
            <Field label="Extracto clave">
              <Textarea
                rows={2}
                placeholder="Qué preguntó o qué oferta llegó..."
                value={sigForm.rawExcerpt}
                onChange={(e) => setSigForm({ ...sigForm, rawExcerpt: e.target.value })}
              />
            </Field>
            <Button
              disabled={busy || !profileId || !sigForm.actorName.trim() || sigForm.rawExcerpt.trim().length < 3}
              onClick={() =>
                run(
                  () =>
                    socialApi.post(`/profiles/${profileId}/qualitative-signals`, {
                      signalDate: sigForm.signalDate,
                      channel: sigForm.channel,
                      signalType: sigForm.signalType,
                      actorName: sigForm.actorName.trim(),
                      ...(sigForm.actorRoleCompany.trim()
                        ? { actorRoleCompany: sigForm.actorRoleCompany.trim() }
                        : {}),
                      rawExcerpt: sigForm.rawExcerpt.trim(),
                    }),
                  "Señal cualitativa registrada.",
                )
              }
            >
              Guardar señal
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
