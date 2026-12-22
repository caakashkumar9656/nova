import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  ExternalLink,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { YouTubeVideo } from "../types/nova";

export interface HolographicMediaPlayerHandle {
  pause: () => void;
  play: () => void;
  togglePlayPause: () => boolean; // returns true if now paused
  mute: () => void;
  unmute: () => void;
  setVolume: (vol: number) => void;
  volumeUp: (step?: number) => number;
  volumeDown: (step?: number) => number;
  duckForCommand: (durationMs?: number) => void;
  cancelDuck: (restoreVolume?: boolean) => void;
}

interface HolographicMediaPlayerProps {
  video: YouTubeVideo;
  minimized: boolean;
  panelOpen?: boolean;
  hasPrev?: boolean;
  hasNext?: boolean;
  commandModeActive?: boolean;
  isListening?: boolean;
  heardText?: string;
  lastActionLabel?: string | null;
  fastEnInEnabled?: boolean;
  onToggleFastEnIn?: (enabled: boolean) => void;
  onDuckAndCommand?: () => void;
  onToggleMinimize: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
}

const VALID_VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;

function postYouTubeCommand(
  iframe: HTMLIFrameElement | null,
  func: string,
  args: unknown[] = []
): void {
  if (!iframe?.contentWindow) return;
  try {
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*"
    );
  } catch {
    // Ignore cross-origin postMessage errors
  }
}

// Strictly memoized so live HUD updates (clock, terminal logs, theme, transcripts)
// NEVER re-render or stutter the embedded YouTube iframe.
export const HolographicMediaPlayer = memo(
  forwardRef<HolographicMediaPlayerHandle, HolographicMediaPlayerProps>(
    function HolographicMediaPlayer(
      {
        video,
        minimized,
        panelOpen = false,
        hasPrev = false,
        hasNext = false,
        commandModeActive = true,
        isListening = false,
        heardText = "",
        lastActionLabel = null,
        fastEnInEnabled = true,
        onToggleFastEnIn,
        onDuckAndCommand,
        onToggleMinimize,
        onPrev,
        onNext,
        onClose,
      },
      ref
    ) {
      const iframeRef = useRef<HTMLIFrameElement | null>(null);
      const [isPaused, setIsPaused] = useState(false);
      const [isMuted, setIsMuted] = useState(false);
      const [isDucking, setIsDucking] = useState(false);
      const volumeRef = useRef<number>(100);
      const pausedRef = useRef<boolean>(false);
      const duckTimerRef = useRef<number | null>(null);

      const clearDuckTimer = useCallback(() => {
        if (duckTimerRef.current !== null) {
          window.clearTimeout(duckTimerRef.current);
          duckTimerRef.current = null;
        }
      }, []);

      // Reset visual play/mute/duck state only when switching to a brand new video ID
      useEffect(() => {
        clearDuckTimer();
        setIsPaused(false);
        pausedRef.current = false;
        setIsMuted(false);
        setIsDucking(false);
        volumeRef.current = 100;
      }, [video.videoId, clearDuckTimer]);

      useEffect(() => clearDuckTimer, [clearDuckTimer]);

      const pause = useCallback(() => {
        postYouTubeCommand(iframeRef.current, "pauseVideo");
        pausedRef.current = true;
        setIsPaused(true);
      }, []);

      const play = useCallback(() => {
        postYouTubeCommand(iframeRef.current, "playVideo");
        pausedRef.current = false;
        setIsPaused(false);
      }, []);

      const togglePlayPause = useCallback(() => {
        if (pausedRef.current) {
          play();
          return false;
        }
        pause();
        return true;
      }, [pause, play]);

      const mute = useCallback(() => {
        postYouTubeCommand(iframeRef.current, "mute");
        setIsMuted(true);
      }, []);

      const unmute = useCallback(() => {
        postYouTubeCommand(iframeRef.current, "unMute");
        setIsMuted(false);
      }, []);

      const setVolume = useCallback((vol: number) => {
        const clamped = Math.max(0, Math.min(100, Math.round(vol)));
        volumeRef.current = clamped;
        postYouTubeCommand(iframeRef.current, "setVolume", [clamped]);
        if (clamped === 0) {
          setIsMuted(true);
        } else {
          postYouTubeCommand(iframeRef.current, "unMute");
          setIsMuted(false);
        }
      }, []);

      const volumeUp = useCallback(
        (step = 20) => {
          const next = Math.min(100, volumeRef.current + step);
          setVolume(next);
          return next;
        },
        [setVolume]
      );

      const volumeDown = useCallback(
        (step = 20) => {
          const next = Math.max(0, volumeRef.current - step);
          setVolume(next);
          return next;
        },
        [setVolume]
      );

      const cancelDuck = useCallback(
        (restoreVolume = false) => {
          clearDuckTimer();
          setIsDucking(false);
          if (restoreVolume) {
            postYouTubeCommand(iframeRef.current, "setVolume", [100]);
            volumeRef.current = 100;
          }
        },
        [clearDuckTimer]
      );

      const duckForCommand = useCallback(
        (durationMs = 4000) => {
          clearDuckTimer();
          setIsDucking(true);
          postYouTubeCommand(iframeRef.current, "setVolume", [15]);
          volumeRef.current = 15;
          duckTimerRef.current = window.setTimeout(() => {
            duckTimerRef.current = null;
            setIsDucking(false);
            postYouTubeCommand(iframeRef.current, "setVolume", [100]);
            volumeRef.current = 100;
          }, durationMs);
        },
        [clearDuckTimer]
      );

      useImperativeHandle(
        ref,
        () => ({
          pause,
          play,
          togglePlayPause,
          mute,
          unmute,
          setVolume,
          volumeUp,
          volumeDown,
          duckForCommand,
          cancelDuck,
        }),
        [
          pause,
          play,
          togglePlayPause,
          mute,
          unmute,
          setVolume,
          volumeUp,
          volumeDown,
          duckForCommand,
          cancelDuck,
        ]
      );

      const safeId = VALID_VIDEO_ID.test(video.videoId) ? video.videoId : "";
      if (!safeId) return null;

      const embedUrl = `https://www.youtube.com/embed/${safeId}?autoplay=1&rel=0&enablejsapi=1&playsinline=1`;
      const watchUrl = `https://www.youtube.com/watch?v=${safeId}`;

      return (
        <div
          aria-label="Holographic YouTube Player"
          className={
            minimized
              ? "nova-glass fixed bottom-24 right-4 z-40 w-[330px] overflow-hidden rounded-xl transition-transform duration-200 sm:right-7 sm:w-[375px]"
              : `order-1 nova-glass relative z-20 w-full ${
                  panelOpen ? "max-w-xl" : "max-w-2xl"
                } overflow-hidden rounded-xl transition-transform duration-200`
          }
        >
          {/* Crisp theme-aware corner accents */}
          <div className="pointer-events-none absolute -left-px -top-px z-10 h-3.5 w-3.5 border-l-2 border-t-2 border-[var(--nova-accent)]" />
          <div className="pointer-events-none absolute -right-px -top-px z-10 h-3.5 w-3.5 border-r-2 border-t-2 border-[var(--nova-accent)]" />
          <div className="pointer-events-none absolute -bottom-px -left-px z-10 h-3.5 w-3.5 border-b-2 border-l-2 border-[var(--nova-accent)]" />
          <div className="pointer-events-none absolute -bottom-px -right-px z-10 h-3.5 w-3.5 border-b-2 border-r-2 border-[var(--nova-accent)]" />

          {/* Header bar — compact sleek Mini-Player Dock when minimized */}
          <div
            className={`flex items-center justify-between gap-2 bg-[rgba(4,12,22,0.95)] px-3 ${
              minimized ? "py-2.5" : "border-b border-[rgba(var(--nova-accent-rgb),0.18)] py-2"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {minimized ? (
                <div
                  className={`flex h-4 w-5 shrink-0 items-end justify-between gap-[2px] ${
                    isPaused ? "opacity-45" : ""
                  }`}
                  aria-hidden="true"
                >
                  <span
                    className={`h-full w-[3px] rounded-full bg-[var(--nova-accent)] ${
                      isPaused ? "scale-y-25" : "animate-nova-eq-1"
                    }`}
                  />
                  <span
                    className={`h-full w-[3px] rounded-full bg-[var(--nova-accent)] ${
                      isPaused ? "scale-y-50" : "animate-nova-eq-2"
                    }`}
                  />
                  <span
                    className={`h-full w-[3px] rounded-full bg-[var(--nova-accent)] ${
                      isPaused ? "scale-y-25" : "animate-nova-eq-3"
                    }`}
                  />
                  <span
                    className={`h-full w-[3px] rounded-full bg-[var(--nova-accent)] ${
                      isPaused ? "scale-y-50" : "animate-nova-eq-4"
                    }`}
                  />
                </div>
              ) : isPaused ? (
                <Pause className="h-3.5 w-3.5 shrink-0 text-[var(--nova-amber)]" />
              ) : (
                <Play className="h-3.5 w-3.5 shrink-0 text-[var(--nova-accent)]" />
              )}

              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--nova-text)]">
                  {video.title}
                </p>
                <p className="truncate text-[10px] text-[var(--nova-muted)]">
                  {video.channelTitle}
                  {isDucking ? " · Vol 15% (listening)" : isPaused ? " · Paused" : isMuted ? " · Muted" : ""}
                </p>
              </div>
            </div>

            {/* One-tap quick action controls */}
            <div className="flex shrink-0 items-center gap-1">
              {/* Tap to Duck & Command button (also hotkey D) */}
              {onDuckAndCommand && (
                <button
                  type="button"
                  onClick={onDuckAndCommand}
                  title="Duck volume to 15% for 4s & speak command (Hotkey: D)"
                  aria-label="Duck volume and speak command"
                  className={`flex h-7 items-center gap-1 rounded-md border px-2 font-mono text-[10px] font-medium transition-colors ${
                    isDucking
                      ? "border-[var(--nova-amber)] bg-[rgba(255,176,32,0.2)] text-[var(--nova-amber)]"
                      : "border-[rgba(var(--nova-accent-rgb),0.4)] bg-[rgba(var(--nova-accent-rgb),0.1)] text-[var(--nova-accent)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.22)]"
                  }`}
                >
                  <Mic className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline">{isDucking ? "15%" : "Duck"}</span>
                </button>
              )}

              {!minimized && hasPrev && onPrev && (
                <button
                  type="button"
                  onClick={onPrev}
                  title="Previous video (←)"
                  aria-label="Previous video"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(var(--nova-accent-rgb),0.06)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)]"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => togglePlayPause()}
                title={isPaused ? "Resume (Space)" : "Pause (Space)"}
                aria-label={isPaused ? "Resume video" : "Pause video"}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[rgba(var(--nova-accent-rgb),0.36)] bg-[rgba(var(--nova-accent-rgb),0.1)] text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.22)]"
              >
                {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              </button>

              {hasNext && onNext && (
                <button
                  type="button"
                  onClick={onNext}
                  title="Next video (→)"
                  aria-label="Next video"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(var(--nova-accent-rgb),0.06)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
              )}

              {!minimized && (
                <button
                  type="button"
                  onClick={() => (isMuted ? unmute() : mute())}
                  title={isMuted ? "Unmute video" : "Mute video"}
                  aria-label={isMuted ? "Unmute video" : "Mute video"}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(var(--nova-accent-rgb),0.06)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)]"
                >
                  {isMuted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onToggleMinimize}
                title={minimized ? "Expand player" : "Minimize to mini-player"}
                aria-label={minimized ? "Expand player" : "Minimize to mini-player"}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(var(--nova-accent-rgb),0.06)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)]"
              >
                {minimized ? (
                  <Maximize2 className="h-3.5 w-3.5" />
                ) : (
                  <Minimize2 className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                title="Close player (Esc)"
                aria-label="Close player"
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(var(--nova-accent-rgb),0.06)] text-[var(--nova-muted)] transition-colors hover:border-rose-400 hover:bg-rose-950/50 hover:text-rose-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Iframe stays mounted inside a 1x1 offscreen slot when minimized so audio NEVER reloads */}
          <div
            className={
              minimized
                ? "pointer-events-none absolute -bottom-2 -right-2 h-px w-px overflow-hidden opacity-0"
                : "relative aspect-video w-full bg-[#020810]"
            }
          >
            <iframe
              ref={iframeRef}
              key={safeId}
              src={embedUrl}
              title={video.title}
              className="h-full w-full border-0 bg-[#020810]"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>

          {/* Live Heard Debug Pill + Fast en-IN checkbox */}
          <div className="space-y-1.5 border-t border-[rgba(var(--nova-accent-rgb),0.14)] bg-[rgba(4,12,22,0.95)] px-3 py-2 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`flex min-w-0 items-center gap-1.5 truncate font-mono tracking-[0.06em] ${
                  commandModeActive
                    ? isDucking
                      ? "text-[var(--nova-amber)]"
                      : isListening
                        ? "text-[var(--nova-accent)]"
                        : "text-[var(--nova-text)]/80"
                    : "text-[var(--nova-muted)]"
                }`}
              >
                {commandModeActive ? (
                  <Mic className="h-3 w-3 shrink-0" />
                ) : (
                  <MicOff className="h-3 w-3 shrink-0" />
                )}
                <span className="truncate">
                  {heardText
                    ? `HEARD: "${heardText}"`
                    : commandModeActive
                      ? 'MIC LIVE — say "stop", "next", "pause"'
                      : "MIC PAUSED — press M"}
                </span>
              </span>

              {lastActionLabel ? (
                <span className="shrink-0 whitespace-nowrap font-mono text-[9px] tracking-[0.08em] text-[var(--nova-accent)]">
                  {lastActionLabel}
                </span>
              ) : (
                <a
                  href={watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-[var(--nova-accent)] transition-colors hover:text-white"
                >
                  <span>{minimized ? "YT" : "YouTube"}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {!minimized && onToggleFastEnIn && (
              <div className="flex items-center justify-between gap-2 border-t border-[rgba(var(--nova-accent-rgb),0.1)] pt-1.5">
                <label className="flex cursor-pointer select-none items-center gap-1.5 text-[10px] text-[var(--nova-muted)] hover:text-[var(--nova-text)]">
                  <input
                    type="checkbox"
                    checked={fastEnInEnabled}
                    onChange={(e) => onToggleFastEnIn(e.target.checked)}
                    className="h-3 w-3 accent-[var(--nova-accent)]"
                  />
                  <span>Fast English/Manglish commands during music (en-IN)</span>
                </label>
                <a
                  href={watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-[var(--nova-muted)] transition-colors hover:text-[var(--nova-accent)]"
                >
                  <span>Open</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      );
    }
  )
);
