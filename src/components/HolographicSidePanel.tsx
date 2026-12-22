import { memo, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ExternalLink,
  FileText,
  Play,
  BookOpen,
  X,
  Globe,
  TvMinimalPlay,
  Sparkles,
  Download,
  Maximize2,
  Copy,
  Check,
  Wand2,
  Eraser,
  RefreshCw,
  AlertTriangle,
  Code2,
  Music2,
  Image as ImageIcon,
  Eye,
  Loader2,
} from "lucide-react";
import type {
  NovaArtifact,
  ResourceCard,
  ResourceKind,
  YouTubeVideo,
} from "../types/nova";

interface HolographicSidePanelProps {
  mode: "articles" | "videos" | "studio";
  cards: ResourceCard[];
  videos?: YouTubeVideo[];
  artifacts?: NovaArtifact[];
  progressLabel?: string | null;
  activeVideoId?: string;
  queryContext?: string;
  onSelectVideo?: (video: YouTubeVideo) => void;
  onTransformImage?: (action: "UPSCALE" | "REMOVE_BG", artifact: NovaArtifact) => void;
  onRegenerateImage?: (prompt: string) => void;
  onTryProxyMode?: () => void;
  activeTab?: StudioTab;
  onTabChange?: (tab: StudioTab) => void;
  onClear: () => void;
}

export type StudioTab = "ALL" | "MEDIA" | "SEARCH" | "FILES/CODE";

function isSafeHref(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith("blob:") || url.startsWith("data:image/") || url.startsWith("data:audio/")) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function getKindMeta(kind: ResourceKind) {
  switch (kind) {
    case "video":
      return { label: "Video", cta: "Watch Video", Icon: Play, accent: "text-[var(--nova-accent)]" };
    case "research":
      return { label: "Research", cta: "View Paper", Icon: BookOpen, accent: "text-[var(--nova-amber)]" };
    default:
      return { label: "Article", cta: "View Article", Icon: FileText, accent: "text-[var(--nova-accent)]" };
  }
}

function triggerDownload(src: string, filename: string): void {
  const a = document.createElement("a");
  a.href = src;
  a.download = filename;
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface ImageArtifactCardProps {
  artifact: NovaArtifact;
  onFullscreen: (src: string, title: string) => void;
  onTransform?: (action: "UPSCALE" | "REMOVE_BG", artifact: NovaArtifact) => void;
  onRegenerate?: (prompt: string) => void;
}

function ImageArtifactCard({
  artifact,
  onFullscreen,
  onTransform,
  onRegenerate,
}: ImageArtifactCardProps) {
  const rawSrc = artifact.dataUri || artifact.url || "";
  const [failedDirect, setFailedDirect] = useState(false);
  const [usingProxy, setUsingProxy] = useState(false);
  const [failedProxy, setFailedProxy] = useState(false);

  const isRemoteHttp = /^https?:\/\//i.test(rawSrc);
  const displaySrc =
    usingProxy && isRemoteHttp
      ? `/api/ai-proxy?asset=${encodeURIComponent(rawSrc)}`
      : rawSrc;

  return (
    <div className="rounded-xl border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(4,14,24,0.78)] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--nova-accent)]" />
          <span className="truncate font-mono text-[10px] font-semibold tracking-wider text-[var(--nova-accent)]">
            {artifact.provider.toUpperCase()} · {artifact.model}
          </span>
        </div>
        <span className="shrink-0 font-mono text-[9px] text-[var(--nova-muted)]">
          {artifact.capability || "IMAGE"}
        </span>
      </div>

      {/* Image Display with onError Proxy Retry + Direct Link Fallback */}
      {!displaySrc || failedProxy ? (
        <div className="space-y-2 rounded-lg border border-amber-400/35 bg-amber-950/30 p-3 text-xs text-amber-100">
          <p className="font-medium">URL returned, browser blocked display.</p>
          {isRemoteHttp && (
            <div className="flex flex-wrap gap-2">
              <a
                href={rawSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.14)] px-2.5 py-1 text-[11px] text-[var(--nova-text)]"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Open Direct Link</span>
              </a>
            </div>
          )}
        </div>
      ) : failedDirect && !usingProxy ? (
        <div className="space-y-2 rounded-lg border border-amber-400/35 bg-amber-950/30 p-3 text-xs text-amber-100">
          <p className="font-medium">URL returned, browser blocked display.</p>
          <div className="flex flex-wrap gap-2">
            {isRemoteHttp && (
              <button
                type="button"
                onClick={() => {
                  setUsingProxy(true);
                  setFailedProxy(false);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.18)] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[rgba(var(--nova-accent-rgb),0.3)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Load via Proxy</span>
              </button>
            )}
            {isRemoteHttp && (
              <a
                href={rawSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.35)] px-2.5 py-1 text-[11px] text-[var(--nova-text)] hover:border-[var(--nova-accent)]"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Open Direct Link</span>
              </a>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[rgba(var(--nova-accent-rgb),0.22)] bg-[#020810]">
          <img
            src={displaySrc}
            alt={artifact.prompt}
            referrerPolicy="no-referrer"
            onError={() => {
              if (usingProxy) setFailedProxy(true);
              else setFailedDirect(true);
            }}
            className="max-h-64 w-full object-contain"
          />
        </div>
      )}

      <p className="mt-2 line-clamp-2 text-[11px] text-[var(--nova-muted)]">
        {artifact.prompt}
      </p>

      {/* Action Buttons */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {displaySrc && !failedDirect && !failedProxy && (
          <button
            type="button"
            onClick={() => onFullscreen(displaySrc, artifact.prompt)}
            className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
          >
            <Maximize2 className="h-3 w-3 text-[var(--nova-accent)]" />
            <span>Fullscreen</span>
          </button>
        )}
        {displaySrc && (
          <button
            type="button"
            onClick={() => triggerDownload(displaySrc, `nova-${artifact.id}.png`)}
            className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
          >
            <Download className="h-3 w-3 text-[var(--nova-accent)]" />
            <span>Download</span>
          </button>
        )}
        {onTransform && (
          <>
            <button
              type="button"
              onClick={() => onTransform("UPSCALE", artifact)}
              className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
            >
              <Wand2 className="h-3 w-3 text-[var(--nova-accent)]" />
              <span>Upscale</span>
            </button>
            <button
              type="button"
              onClick={() => onTransform("REMOVE_BG", artifact)}
              className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
            >
              <Eraser className="h-3 w-3 text-[var(--nova-accent)]" />
              <span>Remove BG</span>
            </button>
          </>
        )}
        {onRegenerate && (
          <button
            type="button"
            onClick={() => onRegenerate(artifact.prompt)}
            className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
          >
            <RefreshCw className="h-3 w-3 text-[var(--nova-accent)]" />
            <span>Regenerate</span>
          </button>
        )}
      </div>
    </div>
  );
}

function AudioArtifactCard({ artifact }: { artifact: NovaArtifact }) {
  const src = artifact.dataUri || artifact.url || "";
  const [duration, setDuration] = useState<string>("");

  return (
    <div className="rounded-xl border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(4,14,24,0.78)] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Music2 className="h-3.5 w-3.5 shrink-0 text-[var(--nova-accent)]" />
          <span className="truncate font-mono text-[10px] font-semibold tracking-wider text-[var(--nova-accent)]">
            {artifact.provider.toUpperCase()} · {artifact.model}
          </span>
        </div>
        {duration && (
          <span className="shrink-0 font-mono text-[9px] text-[var(--nova-muted)]">
            {duration}
          </span>
        )}
      </div>

      <p className="mb-2 line-clamp-2 text-[11px] text-[var(--nova-text)]/90">
        {artifact.prompt}
      </p>

      {src ? (
        <audio
          controls
          src={src}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d)) {
              const m = Math.floor(d / 60);
              const s = Math.floor(d % 60);
              setDuration(`${m}:${s.toString().padStart(2, "0")}`);
            }
          }}
          className="h-9 w-full"
        />
      ) : (
        <p className="text-[11px] text-amber-300">No playable audio URL returned.</p>
      )}

      {src && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={() => triggerDownload(src, `nova-${artifact.id}.wav`)}
            className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2.5 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
          >
            <Download className="h-3 w-3 text-[var(--nova-accent)]" />
            <span>Download</span>
          </button>
        </div>
      )}
    </div>
  );
}

function CodeOrTextArtifactCard({ artifact }: { artifact: NovaArtifact }) {
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const content = artifact.text || "";
  const isCode = artifact.type === "code";
  const canPreviewHtml =
    isCode &&
    (artifact.language === "html" ||
      artifact.language === "svg" ||
      /<html|<svg|<!doctype/i.test(content));

  return (
    <div className="rounded-xl border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(4,14,24,0.78)] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Code2 className="h-3.5 w-3.5 shrink-0 text-[var(--nova-accent)]" />
          <span className="truncate font-mono text-[10px] font-semibold tracking-wider text-[var(--nova-accent)]">
            {artifact.capability || artifact.type.toUpperCase()} · {artifact.provider}
          </span>
        </div>
        {artifact.language && (
          <span className="font-mono text-[9px] uppercase text-[var(--nova-muted)]">
            {artifact.language}
          </span>
        )}
      </div>

      {isCode ? (
        <pre className="nova-scroll max-h-56 overflow-auto rounded-lg border border-[rgba(var(--nova-accent-rgb),0.18)] bg-[#020810] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--nova-text)]/95">
          <code>{content}</code>
        </pre>
      ) : (
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--nova-text)]/95">
          {content}
        </p>
      )}

      {previewOpen && canPreviewHtml && (
        <div className="mt-2 overflow-hidden rounded-lg border border-[var(--nova-accent)] bg-white">
          <iframe
            title={`Preview ${artifact.id}`}
            sandbox="allow-scripts"
            srcDoc={content}
            className="h-48 w-full border-0"
          />
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(content);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
          className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-400" />
          ) : (
            <Copy className="h-3 w-3 text-[var(--nova-accent)]" />
          )}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            downloadTextFile(
              content,
              `nova-${artifact.id}.${artifact.language === "html" ? "html" : artifact.language === "svg" ? "svg" : "txt"}`
            )
          }
          className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] px-2 py-1 font-mono text-[10px] text-[var(--nova-text)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
        >
          <Download className="h-3 w-3 text-[var(--nova-accent)]" />
          <span>Download</span>
        </button>

        {canPreviewHtml && (
          <button
            type="button"
            onClick={() => setPreviewOpen((p) => !p)}
            className="inline-flex items-center gap-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.35)] bg-[rgba(var(--nova-accent-rgb),0.1)] px-2 py-1 font-mono text-[10px] text-[var(--nova-accent)] hover:border-[var(--nova-accent)]"
          >
            <Eye className="h-3 w-3" />
            <span>{previewOpen ? "Hide Preview" : "Preview HTML"}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export const HolographicSidePanel = memo(function HolographicSidePanel({
  mode,
  cards,
  videos = [],
  artifacts = [],
  progressLabel,
  activeVideoId,
  queryContext,
  onSelectVideo,
  onTransformImage,
  onRegenerateImage,
  onTryProxyMode,
  activeTab,
  onTabChange,
  onClear,
}: HolographicSidePanelProps) {
  const [internalTab, setInternalTab] = useState<StudioTab>("ALL");
  const studioTab = activeTab ?? internalTab;
  const setStudioTab = (next: StudioTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<{ src: string; title: string } | null>(null);

  const safeCards = useMemo(() => cards.filter((c) => isSafeHref(c.url)), [cards]);
  const mediaArtifacts = useMemo(
    () => artifacts.filter((a) => a.type === "image" || a.type === "audio"),
    [artifacts]
  );
  const codeTextArtifacts = useMemo(
    () => artifacts.filter((a) => a.type === "code" || a.type === "text"),
    [artifacts]
  );
  const errorArtifacts = useMemo(
    () => artifacts.filter((a) => a.type === "error"),
    [artifacts]
  );
  const galleryItems = useMemo(() => mediaArtifacts.slice(0, 8), [mediaArtifacts]);

  const isVideoMode = mode === "videos";
  const showMedia = studioTab === "ALL" || studioTab === "MEDIA";
  const showSearch = studioTab === "ALL" || studioTab === "SEARCH";
  const showFiles = studioTab === "ALL" || studioTab === "FILES/CODE";

  const totalCount = isVideoMode
    ? videos.length
    : artifacts.length + safeCards.length;

  return (
    <>
      <motion.aside
        initial={{ opacity: 0, x: 28 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 24 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        aria-label={isVideoMode ? "Matching YouTube videos" : "Holographic Media and Output Stage"}
        className="nova-glass relative flex h-full w-full flex-col overflow-hidden rounded-xl"
      >
        {/* Subtle chamfered corner ticks */}
        <div className="pointer-events-none absolute -left-px -top-px h-4 w-4 border-l-2 border-t-2 border-[var(--nova-accent)]" />
        <div className="pointer-events-none absolute -right-px -top-px h-4 w-4 border-r-2 border-t-2 border-[var(--nova-accent)]" />
        <div className="pointer-events-none absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-[var(--nova-accent)]" />
        <div className="pointer-events-none absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-[var(--nova-accent)]" />

        {/* Panel Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(var(--nova-accent-rgb),0.18)] px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isVideoMode ? (
                <TvMinimalPlay className="h-4 w-4 shrink-0 text-[var(--nova-accent)]" />
              ) : mode === "studio" || artifacts.length > 0 ? (
                <Sparkles className="h-4 w-4 shrink-0 text-[var(--nova-accent)]" />
              ) : (
                <Globe className="h-4 w-4 shrink-0 text-[var(--nova-accent)]" />
              )}
              <h2
                className="truncate text-sm font-semibold tracking-wider text-[var(--nova-text)] sm:text-base"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {isVideoMode ? "YouTube Results" : "Output Studio"}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[var(--nova-muted)]">
              {totalCount} {totalCount === 1 ? "item" : "items"}
              {queryContext ? ` · "${queryContext}"` : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={onClear}
            aria-label="Close panel"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(var(--nova-accent-rgb),0.05)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Glowing Async Job Progress Bar */}
        {progressLabel && (
          <div className="shrink-0 border-b border-[rgba(var(--nova-accent-rgb),0.22)] bg-[rgba(var(--nova-accent-rgb),0.08)] px-4 py-2">
            <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] text-[var(--nova-accent)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{progressLabel}</span>
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[rgba(var(--nova-accent-rgb),0.15)]">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[var(--nova-accent)] shadow-[0_0_10px_var(--nova-accent)]" />
            </div>
          </div>
        )}

        {/* Studio Filter Tabs */}
        {!isVideoMode && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[rgba(var(--nova-accent-rgb),0.14)] px-4 py-2">
            {(["ALL", "MEDIA", "SEARCH", "FILES/CODE"] as StudioTab[]).map((tab) => {
              const active = studioTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStudioTab(tab)}
                  className={`rounded-md border px-2 py-1 font-mono text-[10px] font-medium tracking-wider transition-colors ${
                    active
                      ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.2)] text-[var(--nova-text)]"
                      : "border-transparent text-[var(--nova-muted)] hover:bg-[rgba(var(--nova-accent-rgb),0.08)] hover:text-[var(--nova-text)]"
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        )}

        {/* In-Session Generated Gallery Strip (last 8 media artifacts, memory only) */}
        {!isVideoMode && galleryItems.length > 1 && showMedia && (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[rgba(var(--nova-accent-rgb),0.12)] px-4 py-2">
            {galleryItems.map((item) => {
              const thumbSrc = item.dataUri || item.url || "";
              return item.type === "image" && thumbSrc ? (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightbox({ src: thumbSrc, title: item.prompt })}
                  title={item.prompt}
                  className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[#020810] hover:border-[var(--nova-accent)]"
                >
                  <img
                    src={thumbSrc}
                    alt={item.prompt}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ) : (
                <div
                  key={item.id}
                  title={item.prompt}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(var(--nova-accent-rgb),0.08)] text-[var(--nova-accent)]"
                >
                  <Music2 className="h-4 w-4" />
                </div>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="nova-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3.5 sm:px-5">
          {isVideoMode ? (
            videos.map((video, idx) => {
              const isPlaying = video.videoId === activeVideoId;
              const hideThumb = brokenThumbs[video.videoId];
              return (
                <motion.button
                  key={video.videoId}
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.22) }}
                  onClick={() => onSelectVideo?.(video)}
                  className={`group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                    isPlaying
                      ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.16)]"
                      : "border-[rgba(var(--nova-accent-rgb),0.22)] bg-[var(--nova-surface)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.1)]"
                  }`}
                >
                  <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-[rgba(var(--nova-accent-rgb),0.22)] bg-[#040d18]">
                    {!hideThumb && video.thumbnail ? (
                      <img
                        src={video.thumbnail}
                        alt={video.title}
                        onError={() =>
                          setBrokenThumbs((prev) => ({ ...prev, [video.videoId]: true }))
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--nova-accent)]">
                        <Play className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-medium text-[var(--nova-text)]">
                      {video.title}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-[var(--nova-muted)]">
                      {video.channelTitle}
                    </p>
                  </div>
                </motion.button>
              );
            })
          ) : (
            <>
              {/* Error Artifact Cards */}
              {errorArtifacts.map((errArt) => (
                <div
                  key={errArt.id}
                  className="rounded-xl border border-rose-500/45 bg-rose-950/35 p-3 text-xs text-rose-100"
                >
                  <div className="flex items-center gap-2 font-semibold text-rose-200">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>{errArt.text || "Operation failed"}</span>
                  </div>
                  {errArt.errorDetails && errArt.errorDetails.length > 0 && (
                    <ul className="mt-2 space-y-1 pl-5 font-mono text-[10px] text-rose-200/90 list-disc">
                      {errArt.errorDetails.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  )}
                  {errArt.showProxyHint && onTryProxyMode && (
                    <button
                      type="button"
                      onClick={onTryProxyMode}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-md border border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.18)] px-2.5 py-1 font-mono text-[10px] font-semibold text-white hover:bg-[rgba(var(--nova-accent-rgb),0.3)]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Try via Netlify Proxy</span>
                    </button>
                  )}
                </div>
              ))}

              {/* Media Artifact Cards (Images & Audio) */}
              {showMedia &&
                mediaArtifacts.map((art) =>
                  art.type === "image" ? (
                    <ImageArtifactCard
                      key={art.id}
                      artifact={art}
                      onFullscreen={(src, title) => setLightbox({ src, title })}
                      onTransform={onTransformImage}
                      onRegenerate={onRegenerateImage}
                    />
                  ) : (
                    <AudioArtifactCard key={art.id} artifact={art} />
                  )
                )}

              {/* Files / Code / OCR / Translation Artifacts */}
              {showFiles &&
                codeTextArtifacts.map((art) => (
                  <CodeOrTextArtifactCard key={art.id} artifact={art} />
                ))}

              {/* Search & News Source Cards */}
              {showSearch &&
                safeCards.map((card) => {
                  const meta = getKindMeta(card.kind);
                  const Icon = meta.Icon;
                  return (
                    <a
                      key={card.id}
                      href={card.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group block rounded-xl border border-[rgba(var(--nova-accent-rgb),0.22)] bg-[var(--nova-surface)] p-3.5 transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.1)]"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[10px]">
                        <span className={`flex items-center gap-1 uppercase ${meta.accent}`}>
                          <Icon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        <span className="truncate text-[var(--nova-muted)]">
                          {card.source || card.domain}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs font-medium leading-snug text-[var(--nova-text)] group-hover:text-white">
                        {card.title}
                      </p>
                      {card.snippet && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--nova-muted)]">
                          {card.snippet}
                        </p>
                      )}
                      <div className="mt-2 inline-flex items-center gap-1 font-mono text-[10px] text-[var(--nova-accent)]">
                        <span>{meta.cta}</span>
                        <ExternalLink className="h-3 w-3" />
                      </div>
                    </a>
                  );
                })}
            </>
          )}
        </div>
      </motion.aside>

      {/* Fullscreen Image Lightbox */}
      <AnimatePresence>
        {lightbox && (
          <motion.div
            key="lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Image preview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[92vh] max-w-4xl overflow-hidden rounded-xl border border-[var(--nova-accent)] bg-[#030a13] p-3"
            >
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close fullscreen preview"
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg border border-[rgba(var(--nova-accent-rgb),0.45)] bg-[#030a13]/90 text-white hover:border-[var(--nova-accent)]"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src={lightbox.src}
                alt={lightbox.title}
                referrerPolicy="no-referrer"
                className="max-h-[82vh] max-w-full rounded-lg object-contain"
              />
              <p className="mt-2 truncate text-center text-xs text-[var(--nova-muted)]">
                {lightbox.title}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
});
