"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, Card, Empty, ErrorBox, Input, Loading } from "@/lib/social-ui";
import {
  storageApi,
  type StorageBucket,
  type StorageFileItem,
} from "@/lib/storage-api";

function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function getExt(name: string): string {
  const parts = name.toLowerCase().split(".");
  return parts.length > 1 ? parts.pop() || "" : "";
}

function isImage(name: string): boolean {
  return ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"].includes(
    getExt(name)
  );
}

function isPdf(name: string): boolean {
  return getExt(name) === "pdf";
}

export default function StoragePage() {
  const [buckets, setBuckets] = useState<StorageBucket[]>([]);
  const [activeBucket, setActiveBucket] = useState<string>("");
  const [prefix, setPrefix] = useState<string>("");
  const [folders, setFolders] = useState<string[]>([]);
  const [files, setFiles] = useState<StorageFileItem[]>([]);
  const [search, setSearch] = useState("");

  const [loadingBuckets, setLoadingBuckets] = useState(true);
  const [loadingObjects, setLoadingObjects] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    fileName: string;
    pct: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(
    null
  );

  const [previewFile, setPreviewFile] = useState<StorageFileItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadObjects = useCallback(async (bucket: string, currentPrefix: string) => {
    if (!bucket) return;
    setLoadingObjects(true);
    setError(null);
    try {
      const res = await storageApi.listObjects(bucket, currentPrefix);
      setFolders(res.folders || []);
      setFiles(res.files || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingObjects(false);
    }
  }, []);

  const loadBuckets = useCallback(async () => {
    setLoadingBuckets(true);
    setError(null);
    try {
      const res = await storageApi.getBuckets();
      setBuckets(res.buckets || []);
      const nextBucket =
        res.buckets.find((b) => b.name === res.defaultBucket)?.name ||
        res.buckets[0]?.name ||
        "";
      setActiveBucket((prev) => prev || nextBucket);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingBuckets(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    storageApi
      .getBuckets()
      .then((res) => {
        if (cancelled) return;
        setBuckets(res.buckets || []);
        const nextBucket =
          res.buckets.find((b) => b.name === res.defaultBucket)?.name ||
          res.buckets[0]?.name ||
          "";
        if (nextBucket) setActiveBucket(nextBucket);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingBuckets(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeBucket) return;
    let cancelled = false;
    storageApi
      .listObjects(activeBucket, prefix)
      .then((res) => {
        if (cancelled) return;
        setFolders(res.folders || []);
        setFiles(res.files || []);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingObjects(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeBucket, prefix]);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (!arr.length || !activeBucket) return;
    setUploading(true);
    let okCount = 0;
    try {
      for (const f of arr) {
        setUploadProgress({ fileName: f.name, pct: 0 });
        await storageApi.uploadFile(activeBucket, prefix, f, (pct) => {
          setUploadProgress({ fileName: f.name, pct });
        });
        okCount++;
      }
      showToast(
        okCount === 1
          ? `Archivo "${arr[0].name}" subido correctamente.`
          : `${okCount} archivos subidos correctamente.`
      );
      await loadObjects(activeBucket, prefix);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCreateBucket = async () => {
    const raw = window.prompt(
      "Nombre del nuevo bucket (minúsculas, números y guiones, ej. backups-clientes):"
    );
    if (!raw?.trim()) return;
    try {
      const res = await storageApi.createBucket(raw.trim());
      showToast(`Bucket "${res.name}" creado.`);
      await loadBuckets();
      setActiveBucket(res.name);
      setPrefix("");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleNewFolder = () => {
    const raw = window.prompt("Nombre de la carpeta (ej. facturas-2026):");
    if (!raw?.trim()) return;
    const clean = raw.trim().replace(/^\/+|\/+$/g, "").replace(/\s+/g, "-");
    if (!clean) return;
    setPrefix(`${prefix}${clean}/`);
  };

  const handleCopySignedLink = async (file: StorageFileItem) => {
    try {
      const res = await storageApi.getPresignedUrl(activeBucket, file.key, 86400);
      await navigator.clipboard.writeText(res.url);
      showToast(`Enlace firmado (válido 24h) copiado para "${file.name}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleDelete = async (file: StorageFileItem) => {
    if (!window.confirm(`¿Eliminar permanentemente "${file.name}"?`)) return;
    try {
      await storageApi.deleteObject(activeBucket, file.key);
      showToast(`"${file.name}" eliminado.`);
      await loadObjects(activeBucket, prefix);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const breadcrumbs = prefix ? prefix.split("/").filter(Boolean) : [];
  const filteredFiles = search.trim()
    ? files.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()))
    : files;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-zinc-900">
            Storage S3 (Archivos &amp; Medios)
          </h1>
          <p className="text-xs text-zinc-500">
            Guarda, previsualiza y recupera imágenes, documentos y backups en tu servidor{" "}
            <span className="font-mono">vakaloka</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={handleCreateBucket}>
            + Nuevo bucket
          </Button>
          <Button
            variant="secondary"
            onClick={() => loadObjects(activeBucket, prefix)}
            disabled={loadingObjects}
          >
            ↻ Actualizar
          </Button>
          <Button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || !activeBucket}
          >
            {uploading ? "Subiendo..." : "⬆ Subir archivos"}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleUploadFiles(e.target.files);
            }}
          />
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            toast.isError
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {toast.text}
        </div>
      )}

      <ErrorBox message={error} />

      {/* Bucket selector */}
      {loadingBuckets ? (
        <Loading />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {buckets.map((b) => (
            <button
              key={b.name}
              type="button"
              onClick={() => {
                setActiveBucket(b.name);
                setPrefix("");
              }}
              className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                activeBucket === b.name
                  ? "bg-zinc-900 text-white"
                  : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {b.name}
            </button>
          ))}
        </div>
      )}

      {/* Drag & Drop upload area */}
      {activeBucket && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) {
              handleUploadFiles(e.dataTransfer.files);
            }
          }}
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
            dragging
              ? "border-emerald-500 bg-emerald-50/70"
              : "border-zinc-300 bg-zinc-50/60"
          }`}
        >
          <p className="text-sm font-medium text-zinc-700">
            {uploadProgress
              ? `Subiendo "${uploadProgress.fileName}" — ${uploadProgress.pct}%`
              : uploading
                ? "Subiendo archivos a Storage S3..."
                : `Arrastra imágenes, documentos o archivos pesados aquí para subir a "${activeBucket}/${prefix}"`}
          </p>
          {uploadProgress && (
            <div className="mx-auto mt-2.5 h-2 max-w-md overflow-hidden rounded-full bg-zinc-200">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${uploadProgress.pct}%` }}
              />
            </div>
          )}
          <p className="mt-1 text-xs text-zinc-400">
            Subida directa S3 + multipart automática para archivos pesados (videos, ZIPs, PDFs, backups de varios GB).
          </p>
        </div>
      )}

      {/* Navigation bar */}
      {activeBucket && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 font-mono text-xs">
              <button
                type="button"
                onClick={() => setPrefix("")}
                className="rounded px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                {activeBucket}/
              </button>
              {breadcrumbs.map((part, idx) => {
                const target = breadcrumbs.slice(0, idx + 1).join("/") + "/";
                return (
                  <span key={target} className="flex items-center gap-1">
                    <span className="text-zinc-400">/</span>
                    <button
                      type="button"
                      onClick={() => setPrefix(target)}
                      className="rounded px-1.5 py-1 text-zinc-700 hover:bg-zinc-100"
                    >
                      {part}
                    </button>
                  </span>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-52">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar archivo..."
                />
              </div>
              <Button variant="secondary" onClick={handleNewFolder}>
                + Carpeta
              </Button>
            </div>
          </div>

          {loadingObjects ? (
            <Loading />
          ) : folders.length === 0 && filteredFiles.length === 0 ? (
            <Empty>
              Esta carpeta está vacía. Sube tu primer archivo arriba para comenzar.
            </Empty>
          ) : (
            <div className="space-y-2">
              {/* Carpetas */}
              {folders.length > 0 && (
                <div className="flex flex-wrap gap-2 pb-2">
                  {folders.map((folder) => {
                    const label = folder.slice(prefix.length).replace(/\/$/, "");
                    return (
                      <button
                        key={folder}
                        type="button"
                        onClick={() => setPrefix(folder)}
                        className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-800 hover:border-emerald-400 hover:bg-emerald-50/40"
                      >
                        <span>📁</span>
                        <span className="font-mono">{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Archivos */}
              {filteredFiles.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredFiles.map((file) => {
                    const img = isImage(file.name);
                    const pdf = isPdf(file.name);
                    const ext = getExt(file.name).toUpperCase() || "FILE";
                    const inlineUrl = storageApi.fileUrl(activeBucket, file.key, false);
                    const downloadUrl = storageApi.fileUrl(activeBucket, file.key, true);

                    return (
                      <div
                        key={file.key}
                        className="flex flex-col justify-between overflow-hidden rounded-xl border border-zinc-200 bg-white"
                      >
                        {img ? (
                          <button
                            type="button"
                            onClick={() => setPreviewFile(file)}
                            className="group relative h-36 w-full overflow-hidden bg-zinc-100"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={inlineUrl}
                              alt={file.name}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                          </button>
                        ) : (
                          <div className="flex h-24 items-center justify-center bg-zinc-50">
                            <Badge tone={pdf ? "red" : "blue"}>{ext}</Badge>
                          </div>
                        )}

                        <div className="space-y-2 p-3">
                          <div className="min-w-0">
                            <p
                              className="truncate text-sm font-medium text-zinc-900"
                              title={file.name}
                            >
                              {file.name}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-400">
                              {fmtBytes(file.size)}
                              {file.lastModified
                                ? ` · ${new Date(file.lastModified).toLocaleDateString()}`
                                : ""}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {(img || pdf) && (
                              <Button
                                variant="secondary"
                                className="px-2 py-1 text-xs"
                                onClick={() => setPreviewFile(file)}
                              >
                                Ver
                              </Button>
                            )}
                            <a
                              href={downloadUrl}
                              className="rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50"
                            >
                              Descargar
                            </a>
                            <Button
                              variant="ghost"
                              className="px-2 py-1 text-xs"
                              onClick={() => handleCopySignedLink(file)}
                            >
                              Enlace 24h
                            </Button>
                            <Button
                              variant="danger"
                              className="px-2 py-1 text-xs"
                              onClick={() => handleDelete(file)}
                            >
                              Eliminar
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Modal de vista previa */}
      {previewFile && activeBucket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3">
              <p className="truncate text-sm font-semibold text-zinc-900">
                {previewFile.name}
              </p>
              <div className="flex items-center gap-2">
                <a
                  href={storageApi.fileUrl(activeBucket, previewFile.key, true)}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-50"
                >
                  Descargar
                </a>
                <Button variant="ghost" onClick={() => setPreviewFile(null)}>
                  ✕
                </Button>
              </div>
            </div>
            <div className="flex max-h-[78vh] items-center justify-center overflow-auto bg-zinc-950 p-4">
              {isImage(previewFile.name) ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={storageApi.fileUrl(activeBucket, previewFile.key, false)}
                  alt={previewFile.name}
                  className="max-h-[72vh] max-w-full rounded object-contain"
                />
              ) : isPdf(previewFile.name) ? (
                <iframe
                  src={storageApi.fileUrl(activeBucket, previewFile.key, false)}
                  title={previewFile.name}
                  className="h-[72vh] w-full rounded bg-white"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
