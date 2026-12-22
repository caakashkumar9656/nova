import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  Lock,
  MessageSquare,
  AlertCircle,
  PanelRightOpen,
  Settings,
  X,
  Newspaper,
  Music,
  Cpu,
  Eraser,
  ExternalLink,
  KeyRound,
  Paperclip,
  Image as ImageIcon,
  Music2,
  AudioLines,
  Languages,
  ScanText,
  Sparkles,
  Box,
  Bell,
  BellOff,
  Hand,
} from "lucide-react";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { LockScreen } from "./components/LockScreen";
import { BootSequence } from "./components/BootSequence";
import { NovaCoreOrb } from "./components/NovaCoreOrb";
import { NovaCoreOrb3D } from "./components/NovaCoreOrb3D";
import { AmbientParticles } from "./components/AmbientParticles";
import { LiveWaveform } from "./components/LiveWaveform";
import { GestureController } from "./components/GestureController";
import type { AirGesture } from "./components/GestureController";
import { HolographicSidePanel } from "./components/HolographicSidePanel";
import type { StudioTab } from "./components/HolographicSidePanel";
import { HolographicMediaPlayer } from "./components/HolographicMediaPlayer";
import type { HolographicMediaPlayerHandle } from "./components/HolographicMediaPlayer";
import { SettingsModal, getSavedYouTubeApiKey } from "./components/SettingsModal";
import type { SettingsTab } from "./components/SettingsModal";
import { ActiveBrainBadge } from "./components/ActiveBrainBadge";
import { TranscriptDrawer } from "./components/TranscriptDrawer";
import { HudClock } from "./components/HudClock";
import { ThemeSwitcher, getThemeRgb } from "./components/ThemeSwitcher";
import type { HudTheme } from "./components/ThemeSwitcher";
import { ActivityTerminal } from "./components/ActivityTerminal";
import type { ActivityEvent } from "./components/ActivityTerminal";
import { ConnectedAppsDock } from "./components/ConnectedAppsDock";
import { LiveNewsMiniPanel } from "./components/LiveNewsMiniPanel";
import { playHudChime, useSpeechAssistant } from "./hooks/useSpeechAssistant";
import { loadSfxEnabled, playSfx, saveSfxEnabled } from "./utils/sfxEngine";
import {
  loadAiBrainHubSettings,
  routeChatRequest,
  saveAiBrainHubSettings,
} from "./services/aiRouter";
import type {
  ActiveBrainTelemetry,
  AiBrainHubSettings,
  AutoProfile,
} from "./services/aiRouter";
import {
  detectCapability,
  executeCapability,
  extractCodeArtifactFromReply,
} from "./services/capabilityRouter";
import { searchYouTubeVideos } from "./utils/youtube";
import {
  extractWakeWord,
  parseAiActionTag,
  routeLocalCommand,
} from "./utils/commandRouter";
import type {
  CommandPayload,
  ConnectedApp,
  NovaAppAction,
} from "./utils/commandRouter";
import type {
  AttachedFile,
  CapabilityType,
  ChatMessage,
  NovaArtifact,
  NovaState,
  ResourceCard,
  VoiceLang,
  YouTubeVideo,
} from "./types/nova";

const SESSION_UNLOCKED_KEY = "nova_unlocked";
const SESSION_TOKEN_KEY = "nova_session_token";
const HUD_THEME_KEY = "nova_hud_theme";
const PERF_MODE_KEY = "nova_perf_mode";

function loadInitialPerfMode(): "3d" | "2d" {
  try {
    const saved = window.localStorage.getItem(PERF_MODE_KEY);
    if (saved === "2d" || saved === "3d") return saved;
  } catch {
    // Ignore storage errors
  }
  return "3d";
}

function loadInitialTheme(): HudTheme {
  try {
    const saved = window.localStorage.getItem(HUD_THEME_KEY);
    if (saved === "cyan" || saved === "gold" || saved === "crimson") return saved;
  } catch {
    // Ignore storage access errors
  }
  return "cyan";
}

function containsMalayalam(text: string): boolean {
  return /[\u0D00-\u0D7F]/.test(text);
}

function formatLogTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatMessageTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusLabel(
  state: NovaState,
  hasError: boolean,
  lang: VoiceLang,
  handsFreeEnabled: boolean,
  isPlayingMedia: boolean
): string {
  if (hasError) return "SYSTEM NOTICE — CHECK MESSAGE BELOW";
  if (state === "thinking") return "PROCESSING & RETRIEVING DATA...";
  if (state === "speaking") return "TRANSMITTING RESPONSE...";
  if (isPlayingMedia) {
    return handsFreeEnabled
      ? `MIC LIVE (${lang.toUpperCase()}) — SAY "STOP", "NEXT", "PAUSE"`
      : "MEDIA FOCUS MODE — MIC PAUSED (PRESS M)";
  }
  if (state === "listening") {
    return `HANDS-FREE LISTENING (${lang.toUpperCase()})...`;
  }
  if (!handsFreeEnabled) return "MICROPHONE PAUSED — CLICK RESUME MIC";
  return "N.O.V.A. ONLINE — READY FOR COMMANDS";
}

export default function App() {
  const [authPhase, setAuthPhase] = useState<"checking" | "locked" | "booting" | "unlocked">(
    "checking"
  );
  const [sessionToken, setSessionToken] = useState<string | null>(null);

  // Instant HUD Color Theme Switcher (Cyan / Mark-85 Gold / Stealth Crimson)
  const [hudTheme, setHudTheme] = useState<HudTheme>(() => loadInitialTheme());
  const accentRgb = useMemo(() => getThemeRgb(hudTheme), [hudTheme]);

  // 3D Full / Lite 2D performance mode, synthesized SFX toggle, and optional Webcam Gestures (default OFF)
  const [perfMode, setPerfMode] = useState<"3d" | "2d">(() => loadInitialPerfMode());
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(() => loadSfxEnabled());
  const [gesturesEnabled, setGesturesEnabled] = useState<boolean>(false);
  const [studioTab, setStudioTab] = useState<StudioTab>("ALL");

  // Malayalam (ml-IN) and Hands-Free Continuous Listening ON by default
  const [voiceLang, setVoiceLang] = useState<VoiceLang>("ml-IN");
  const [fastEnInDuringMusic, setFastEnInDuringMusic] = useState<boolean>(true);
  const [handsFreeEnabled, setHandsFreeEnabled] = useState<boolean>(true);

  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);

  const [inputText, setInputText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lastUserTranscript, setLastUserTranscript] = useState<string>("");
  const [latestReply, setLatestReply] = useState<string>(
    "All systems are online and standing by, Akash. How may I assist you today?"
  );
  const [apiError, setApiError] = useState<string | null>(null);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);

  // Live System Activity Terminal events
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>(() => [
    {
      id: "init-1",
      time: formatLogTime(),
      tag: "ONLINE",
      message: "NEURAL CORE READY",
    },
  ]);

  // Side Panel / Output Studio state (News/Articles, YouTube Videos, Media/Code/Artifacts)
  const [panelMode, setPanelMode] = useState<"articles" | "videos" | "studio">("articles");
  const [panelCards, setPanelCards] = useState<ResourceCard[]>([]);
  const [videoResults, setVideoResults] = useState<YouTubeVideo[]>([]);
  const [panelQuery, setPanelQuery] = useState<string>("");
  const [panelOpen, setPanelOpen] = useState(false);

  // Universal Capability Router & Output Studio state (in-memory only; never save huge Base64 to localStorage)
  const [artifacts, setArtifacts] = useState<NovaArtifact[]>([]);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [attachedFile, setAttachedFile] = useState<AttachedFile | null>(null);
  const [forcedTool, setForcedTool] = useState<CapabilityType | null>(null);
  const lastImageRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // In-App Holographic Media Player state
  const [activeVideo, setActiveVideo] = useState<YouTubeVideo | null>(null);
  const [currentVideoIndex, setCurrentVideoIndex] = useState<number>(0);
  const [playerMinimized, setPlayerMinimized] = useState(false);
  const mediaPlayerRef = useRef<HolographicMediaPlayerHandle | null>(null);

  // Explicit Connected App launch card fallback (if popup blocked or for one-tap open)
  const [launchAppCard, setLaunchAppCard] = useState<ConnectedApp | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [lastActionLabel, setLastActionLabel] = useState<string | null>(null);
  const actionToastTimerRef = useRef<number | null>(null);

  // Settings Modal (AI Brain Hub + YouTube Data API v3 Key)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("brain");
  const [settingsPromptReason, setSettingsPromptReason] = useState<string | null>(null);
  const [youtubeApiKey, setYoutubeApiKey] = useState<string>(() => getSavedYouTubeApiKey().key);

  // Multi-Provider AI Brain Hub state & live telemetry badge
  const [hubSettings, setHubSettings] = useState<AiBrainHubSettings>(() =>
    loadAiBrainHubSettings()
  );
  const [activeBrain, setActiveBrain] = useState<ActiveBrainTelemetry | null>(null);

  const [logOpen, setLogOpen] = useState(false);

  // ── Live Refs (prevents ANY stale closure bugs inside recognition.onresult) ──
  const shouldGreetRef = useRef(false);
  const isThinkingRef = useRef(false);
  const voiceLangRef = useRef<VoiceLang>(voiceLang);
  const youtubeKeyRef = useRef<string>(youtubeApiKey);
  const handsFreeRef = useRef<boolean>(handsFreeEnabled);
  const currentVideoRef = useRef<YouTubeVideo | null>(activeVideo);
  const playlistRef = useRef<YouTubeVideo[]>(videoResults);
  const currentIndexRef = useRef<number>(currentVideoIndex);
  const isPlayingRef = useRef<boolean>(Boolean(activeVideo));
  const settingsOpenRef = useRef<boolean>(settingsOpen);
  const logOpenRef = useRef<boolean>(logOpen);
  const mutedRef = useRef<boolean>(muted);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const sessionTokenRef = useRef<string | null>(sessionToken);
  const hubSettingsRef = useRef<AiBrainHubSettings>(hubSettings);
  const attachedFileRef = useRef<AttachedFile | null>(attachedFile);
  const forcedToolRef = useRef<CapabilityType | null>(forcedTool);
  const lastActionTimeRef = useRef<Record<string, number>>({});
  const executeActionRef = useRef<
    (
      action: NovaAppAction,
      payload?: CommandPayload,
      meta?: {
        source?: "local" | "ai" | "key";
        elapsedMs?: number;
        confirmText?: string;
        silentConfirm?: boolean;
      }
    ) => boolean
  >(() => false);

  // Keep refs tightly synced with every React state change
  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);
  useEffect(() => {
    youtubeKeyRef.current = youtubeApiKey;
  }, [youtubeApiKey]);
  useEffect(() => {
    handsFreeRef.current = handsFreeEnabled;
  }, [handsFreeEnabled]);
  useEffect(() => {
    currentVideoRef.current = activeVideo;
    isPlayingRef.current = Boolean(activeVideo);
    if (activeVideo) {
      const idx = playlistRef.current.findIndex((v) => v.videoId === activeVideo.videoId);
      if (idx !== -1) {
        currentIndexRef.current = idx;
        setCurrentVideoIndex(idx);
      }
    }
  }, [activeVideo]);
  useEffect(() => {
    playlistRef.current = videoResults;
  }, [videoResults]);
  useEffect(() => {
    currentIndexRef.current = currentVideoIndex;
  }, [currentVideoIndex]);
  useEffect(() => {
    settingsOpenRef.current = settingsOpen;
  }, [settingsOpen]);
  useEffect(() => {
    logOpenRef.current = logOpen;
  }, [logOpen]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    sessionTokenRef.current = sessionToken;
  }, [sessionToken]);
  useEffect(() => {
    hubSettingsRef.current = hubSettings;
  }, [hubSettings]);
  useEffect(() => {
    attachedFileRef.current = attachedFile;
  }, [attachedFile]);
  useEffect(() => {
    forcedToolRef.current = forcedTool;
  }, [forcedTool]);

  // Also keep key refs fresh during render for zero-frame delay
  voiceLangRef.current = voiceLang;
  handsFreeRef.current = handsFreeEnabled;
  currentVideoRef.current = activeVideo;
  playlistRef.current = videoResults;
  sessionTokenRef.current = sessionToken;
  hubSettingsRef.current = hubSettings;
  attachedFileRef.current = attachedFile;
  forcedToolRef.current = forcedTool;

  const pushActivity = useCallback((tag: string, message: string) => {
    setActivityEvents((prev) => [
      ...prev.slice(-18),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: formatLogTime(),
        tag,
        message,
      },
    ]);
  }, []);

  // Apply selected theme attribute onto <html> for instant zero-lag CSS switching
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", hudTheme);
    try {
      window.localStorage.setItem(HUD_THEME_KEY, hudTheme);
    } catch {
      // Ignore
    }
  }, [hudTheme]);

  const handleThemeChange = useCallback(
    (next: HudTheme) => {
      setHudTheme(next);
      const label =
        next === "gold"
          ? "MARK-85 GOLD"
          : next === "crimson"
            ? "STEALTH CRIMSON"
            : "N.O.V.A. CYAN";
      pushActivity("THEME", `${label} ACTIVE`);
    },
    [pushActivity]
  );

  // Smart Media Focus Mode pauses Canvas rAF loops & heavy CSS blur while video plays
  const mediaFocusMode = Boolean(activeVideo);
  const mediaCommandMode = Boolean(activeVideo && handsFreeEnabled);

  // Automatically switch to en-IN during music for lightning-fast English/Manglish commands,
  // then restore the user's chosen language the instant the player closes.
  const effectiveRecognitionLang: VoiceLang =
    activeVideo && fastEnInDuringMusic ? "en-IN" : voiceLang;

  const showActionToast = useCallback((label: string) => {
    setActionToast(label);
    if (actionToastTimerRef.current !== null) {
      window.clearTimeout(actionToastTimerRef.current);
    }
    actionToastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
      actionToastTimerRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (actionToastTimerRef.current !== null) {
        window.clearTimeout(actionToastTimerRef.current);
      }
      if (attachedFileRef.current?.previewUrl) {
        URL.revokeObjectURL(attachedFileRef.current.previewUrl);
      }
    };
  }, []);

  const clearAttachedFile = useCallback(() => {
    setAttachedFile((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
    attachedFileRef.current = null;
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const pushArtifact = useCallback((artifact: NovaArtifact, openStudio = true) => {
    setArtifacts((prev) => [artifact, ...prev].slice(0, 16));
    if (artifact.type === "image" && (artifact.dataUri || artifact.url)) {
      lastImageRef.current = artifact.dataUri || artifact.url || null;
    }
    if (openStudio) {
      setPanelMode("studio");
      setPanelOpen(true);
    }
  }, []);

  const novaState: NovaState = isThinking
    ? "thinking"
    : isSpeaking
      ? "speaking"
      : isListening
        ? "listening"
        : "idle";

  useEffect(() => {
    const unlockedFlag = window.sessionStorage.getItem(SESSION_UNLOCKED_KEY);
    const savedToken = window.sessionStorage.getItem(SESSION_TOKEN_KEY);

    if (unlockedFlag !== "true" || !savedToken) {
      setAuthPhase("locked");
      return;
    }

    let active = true;
    fetch("/api/auth/session", {
      headers: { Authorization: `Bearer ${savedToken}` },
    })
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setSessionToken(savedToken);
          setAuthPhase("unlocked");
          pushActivity("AUTH", "SESSION VERIFIED");
        } else {
          window.sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
          window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
          setAuthPhase("locked");
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthPhase("locked");
      });

    return () => {
      active = false;
    };
  }, [pushActivity]);

  const handleLock = useCallback(() => {
    window.sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
    window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    isThinkingRef.current = false;
    currentVideoRef.current = null;
    isPlayingRef.current = false;
    playlistRef.current = [];
    currentIndexRef.current = 0;
    setSessionToken(null);
    setHandsFreeEnabled(true);
    setIsListening(false);
    setIsThinking(false);
    setIsSpeaking(false);
    setPanelOpen(false);
    setPanelCards([]);
    setVideoResults([]);
    setArtifacts([]);
    setProgressLabel(null);
    setForcedTool(null);
    forcedToolRef.current = null;
    setGesturesEnabled(false);
    lastImageRef.current = null;
    clearAttachedFile();
    setActiveVideo(null);
    setCurrentVideoIndex(0);
    setPlayerMinimized(false);
    setSettingsOpen(false);
    setLogOpen(false);
    setApiError(null);
    setSearchNotice(null);
    setInputText("");
    setLastUserTranscript("");
    setMessages([]);
    setLatestReply(
      "All systems are online and standing by, Akash. How may I assist you today?"
    );
    setAuthPhase("locked");
  }, [clearAttachedFile]);

  const submitCommandRef = useRef<
    (raw: string, opts?: { fromVoice?: boolean; forcedTool?: CapabilityType | null }) => void
  >(() => {});

  // Instant interim command check — ALWAYS reads live refs, enforces 1200ms per-action cooldown
  const handleInterimCommandCheck = useCallback((candidate: string): boolean => {
    const isMediaActive = Boolean(currentVideoRef.current);
    const match = routeLocalCommand(candidate, {
      isMediaActive,
      isInterim: true,
    });
    if (!match) return false;

    const now = Date.now();
    const lastFired = lastActionTimeRef.current[match.action] ?? 0;
    if (now - lastFired < 1200) {
      // Same action already triggered inside 1200ms cooldown — ignore duplicate interim chunk
      return true;
    }
    lastActionTimeRef.current[match.action] = now;

    setInputText("");
    setLastUserTranscript(candidate);
    const confirmText =
      containsMalayalam(candidate) || voiceLangRef.current === "ml-IN"
        ? match.confirmationMl
        : match.confirmationEn;

    executeActionRef.current(match.action, match.payload, {
      source: "local",
      elapsedMs: match.elapsedMs,
      confirmText,
    });
    return true;
  }, []);

  const {
    isSttSupported,
    interimTranscript,
    liveHeard,
    voiceError,
    ttsNotice,
    clearVoiceError,
    micLevel,
    speechLevel,
    manualResume,
    manualPause,
    resetRecognitionBuffer,
    speak,
    stopSpeaking,
  } = useSpeechAssistant({
    active: authPhase === "unlocked",
    handsFreeEnabled,
    isBusy: isThinking,
    mediaCommandMode,
    muted,
    recognitionLang: effectiveRecognitionLang,
    onInterimCommandCheck: handleInterimCommandCheck,
    onFinalTranscript: (transcript) =>
      submitCommandRef.current(transcript, { fromVoice: true }),
    onSpeakingChange: setIsSpeaking,
    onListeningChange: setIsListening,
  });

  // Start video playback + engage Media Focus Mode while keeping MIC in instant Command Mode
  const startVideoPlayback = useCallback(
    (video: YouTubeVideo, expandPlayer = true) => {
      stopSpeaking();
      const idx = playlistRef.current.findIndex((v) => v.videoId === video.videoId);
      if (idx !== -1) {
        currentIndexRef.current = idx;
        setCurrentVideoIndex(idx);
      }
      currentVideoRef.current = video;
      isPlayingRef.current = true;
      setActiveVideo(video);
      if (expandPlayer) setPlayerMinimized(false);
      pushActivity("AUDIO", "PLAYER ACTIVE — INSTANT COMMAND MODE");
      if (handsFreeRef.current) {
        manualResume();
      }
    },
    [manualResume, pushActivity, stopSpeaking]
  );

  // Stable callbacks for React.memo HolographicMediaPlayer
  const handleTogglePlayerMinimize = useCallback(() => {
    setPlayerMinimized((prev) => {
      pushActivity("AUDIO", prev ? "PLAYER EXPANDED" : "DOCKED MINI-PLAYER");
      return !prev;
    });
  }, [pushActivity]);

  // HARD STOP / CLOSE: immediately clears currentVideo & unmounts YouTube iframe so audio stops instantaneously
  const handleClosePlayer = useCallback(() => {
    mediaPlayerRef.current?.cancelDuck(false);
    currentVideoRef.current = null;
    isPlayingRef.current = false;
    setActiveVideo(null);
    setPlayerMinimized(false);
    pushActivity("FOCUS", "MEDIA CLOSED — IFRAME UNMOUNTED");
  }, [pushActivity]);

  // Reliable Next / Previous Song using live refs (playlistRef + currentIndexRef)
  const handleStepPlaylist = useCallback(
    (direction: 1 | -1): YouTubeVideo | null => {
      const list = playlistRef.current;
      const current = currentVideoRef.current;
      if (!list || list.length === 0) return null;
      if (list.length === 1) return current;

      let idx = currentIndexRef.current;
      if (idx < 0 || idx >= list.length || (current && list[idx]?.videoId !== current.videoId)) {
        idx = current ? list.findIndex((v) => v.videoId === current.videoId) : 0;
      }
      const nextIdx =
        idx === -1 ? 0 : (idx + direction + list.length) % list.length;
      const nextVideo = list[nextIdx];

      mediaPlayerRef.current?.cancelDuck(false);
      currentIndexRef.current = nextIdx;
      currentVideoRef.current = nextVideo;
      isPlayingRef.current = true;
      setCurrentVideoIndex(nextIdx);
      setActiveVideo(nextVideo);
      pushActivity(
        "AUDIO",
        direction === 1
          ? `NEXT TRACK (${nextIdx + 1}/${list.length})`
          : `PREV TRACK (${nextIdx + 1}/${list.length})`
      );
      return nextVideo;
    },
    [pushActivity]
  );

  // Tap to Duck & Command: lower YouTube volume to 15% for 4s while cleanly restarting mic
  const handleDuckAndCommand = useCallback(() => {
    if (!currentVideoRef.current) return;
    mediaPlayerRef.current?.duckForCommand(4000);
    if (!handsFreeRef.current) {
      setHandsFreeEnabled(true);
    }
    stopSpeaking();
    resetRecognitionBuffer(60);
    pushActivity("AUDIO", "DUCK 15% (4s) — LISTENING");
    showActionToast("Listening (15%)");
  }, [pushActivity, resetRecognitionBuffer, showActionToast, stopSpeaking]);

  const handleNextVideo = useCallback(() => {
    handleStepPlaylist(1);
  }, [handleStepPlaylist]);

  const handlePrevVideo = useCallback(() => {
    handleStepPlaylist(-1);
  }, [handleStepPlaylist]);

  const handleClearHud = useCallback(() => {
    setPanelOpen(false);
    setLaunchAppCard(null);
    setApiError(null);
    setSearchNotice(null);
    setProgressLabel(null);
    setForcedTool(null);
    forcedToolRef.current = null;
    clearAttachedFile();
    clearVoiceError();
    setLastUserTranscript("");
    setLatestReply(
      voiceLangRef.current === "ml-IN"
        ? "HUD വൃത്തിയാക്കി, ആകാശ്. പുതിയ നിർദ്ദേശത്തിനായി സജ്ജമാണ്."
        : "HUD cleared, Akash. Ready for your next command."
    );
    pushActivity("HUD", "DISPLAY CLEARED");
  }, [clearAttachedFile, clearVoiceError, pushActivity]);

  // Central near-instant UI/App Action Dispatcher (used by local router, AI Action Bridge & shortcuts)
  const executeAppAction = useCallback(
    (
      action: NovaAppAction,
      payload?: CommandPayload,
      meta?: {
        source?: "local" | "ai" | "key";
        elapsedMs?: number;
        confirmText?: string;
        silentConfirm?: boolean;
      }
    ): boolean => {
      const source = meta?.source ?? "local";
      const elapsedMs = meta?.elapsedMs ?? 0;
      const elapsedTag =
        source === "local"
          ? `local ${elapsedMs}ms`
          : source === "key"
            ? "shortcut"
            : "ai";
      setLastActionLabel(`ACTION: ${action} · ${elapsedMs}ms`);
      pushActivity("ACTION", `${action} (${elapsedTag})`);

      // Always allow immediate barge-in cancellation on any direct command
      stopSpeaking();

      const useMl = voiceLangRef.current === "ml-IN";
      let toast = meta?.confirmText || "";
      let speakConfirm = !meta?.silentConfirm && !currentVideoRef.current;

      switch (action) {
        case "CLOSE_PLAYER": {
          if (currentVideoRef.current) {
            handleClosePlayer();
            toast = toast || (useMl ? "നിർത്തി" : "Closed");
            speakConfirm = !meta?.silentConfirm;
          } else {
            toast = useMl ? "പ്ലെയർ ഇല്ല" : "No video";
          }
          break;
        }
        case "PAUSE_PLAYER": {
          if (currentVideoRef.current) {
            mediaPlayerRef.current?.pause();
            isPlayingRef.current = false;
            toast = toast || (useMl ? "പോസ്" : "Paused");
            speakConfirm = false;
          } else {
            toast = useMl ? "പ്ലെയർ ഇല്ല" : "No video";
          }
          break;
        }
        case "RESUME_PLAYER": {
          if (currentVideoRef.current) {
            mediaPlayerRef.current?.play();
            isPlayingRef.current = true;
            toast = toast || (useMl ? "തുടരുന്നു" : "Resumed");
            speakConfirm = false;
          } else {
            toast = useMl ? "പ്ലെയർ ഇല്ല" : "No video";
          }
          break;
        }
        case "NEXT_VIDEO": {
          const next = handleStepPlaylist(1);
          toast = next ? toast || (useMl ? "അടുത്തത്" : "Next") : useMl ? "ലിസ്റ്റ് ഇല്ല" : "Single track";
          speakConfirm = false;
          break;
        }
        case "PREV_VIDEO": {
          const prev = handleStepPlaylist(-1);
          toast = prev ? toast || (useMl ? "മുമ്പത്തേത്" : "Previous") : useMl ? "ലിസ്റ്റ് ഇല്ല" : "Single track";
          speakConfirm = false;
          break;
        }
        case "MINIMIZE_PLAYER": {
          if (currentVideoRef.current) {
            setPlayerMinimized(true);
            toast = toast || (useMl ? "ചെറുതാക്കി" : "Minimized");
          }
          break;
        }
        case "EXPAND_PLAYER": {
          if (currentVideoRef.current) {
            setPlayerMinimized(false);
            toast = toast || (useMl ? "വലുതാക്കി" : "Expanded");
          }
          break;
        }
        case "MUTE_VIDEO": {
          if (currentVideoRef.current) {
            mediaPlayerRef.current?.mute();
            toast = toast || (useMl ? "മ്യൂട്ട്" : "Muted");
            speakConfirm = false;
          } else {
            setMuted(true);
            toast = toast || (useMl ? "മ്യൂട്ട്" : "Voice muted");
            speakConfirm = false;
          }
          break;
        }
        case "UNMUTE_VIDEO": {
          if (currentVideoRef.current) {
            mediaPlayerRef.current?.unmute();
            toast = toast || (useMl ? "സൗണ്ട് ഓൺ" : "Unmuted");
            speakConfirm = false;
          } else {
            setMuted(false);
            toast = toast || (useMl ? "സൗണ്ട് ഓൺ" : "Voice on");
          }
          break;
        }
        case "VOL_UP": {
          if (currentVideoRef.current) {
            mediaPlayerRef.current?.cancelDuck(false);
            const vol = mediaPlayerRef.current?.volumeUp(payload?.step ?? 20);
            toast = typeof vol === "number" ? `Vol ${vol}%` : "Volume up";
            speakConfirm = false;
          }
          break;
        }
        case "VOL_DOWN": {
          if (currentVideoRef.current) {
            mediaPlayerRef.current?.cancelDuck(false);
            const vol = mediaPlayerRef.current?.volumeDown(payload?.step ?? 20);
            toast = typeof vol === "number" ? `Vol ${vol}%` : "Volume down";
            speakConfirm = false;
          }
          break;
        }
        case "CLEAR_PANEL": {
          setPanelOpen(false);
          setLaunchAppCard(null);
          toast = toast || (useMl ? "വൃത്തിയാക്കി" : "Cleared");
          break;
        }
        case "CLEAR_HUD": {
          handleClearHud();
          toast = toast || (useMl ? "വൃത്തിയാക്കി" : "Cleared");
          break;
        }
        case "THEME_GOLD": {
          handleThemeChange("gold");
          toast = toast || (useMl ? "ഗോൾഡ്" : "Mark-85 Gold");
          break;
        }
        case "THEME_RED": {
          handleThemeChange("crimson");
          toast = toast || (useMl ? "ക്രിംസൺ" : "Crimson");
          break;
        }
        case "THEME_CYAN": {
          handleThemeChange("cyan");
          toast = toast || (useMl ? "സയാൻ" : "Cyan");
          break;
        }
        case "LANG_ML": {
          setVoiceLang("ml-IN");
          pushActivity("VOICE", "MODE: MALAYALAM (ML-IN)");
          toast = toast || "മലയാളം";
          break;
        }
        case "LANG_EN_IN": {
          setVoiceLang("en-IN");
          pushActivity("VOICE", "MODE: FAST ENGLISH/MANGLISH (EN-IN)");
          toast = toast || "EN-IN";
          break;
        }
        case "LANG_EN": {
          setVoiceLang("en-US");
          pushActivity("VOICE", "MODE: ENGLISH (EN-US)");
          toast = toast || "English";
          break;
        }
        case "MUTE_VOICE": {
          setMuted(true);
          pushActivity("AUDIO", "VOICE MUTED");
          toast = toast || (useMl ? "നിശ്ശബ്ദം" : "Voice muted");
          speakConfirm = false;
          break;
        }
        case "UNMUTE_VOICE": {
          setMuted(false);
          pushActivity("AUDIO", "VOICE UNMUTED");
          toast = toast || (useMl ? "ശബ്ദം ഓൺ" : "Voice on");
          break;
        }
        case "OPEN_SETTINGS": {
          setSettingsTab("brain");
          setSettingsPromptReason(null);
          setSettingsOpen(true);
          toast = toast || (useMl ? "സെറ്റിംഗ്സ്" : "Settings");
          break;
        }
        case "CLOSE_SETTINGS": {
          setSettingsOpen(false);
          toast = toast || (useMl ? "അടച്ചു" : "Closed");
          break;
        }
        case "CLEAR_LOG": {
          setActivityEvents([
            {
              id: `clr-${Date.now()}`,
              time: formatLogTime(),
              tag: "HUD",
              message: "LOG CLEARED",
            },
          ]);
          toast = toast || (useMl ? "ലോഗ് മായ്ച്ചു" : "Log cleared");
          break;
        }
        case "OPEN_APP": {
          const app = payload?.app;
          if (app) {
            setLaunchAppCard(app);
            try {
              window.open(app.url, "_blank", "noopener,noreferrer");
            } catch {
              // Popup blocker fallback: launchAppCard stays visible for 1-tap open
            }
            pushActivity("APP", `LAUNCH ${app.name.toUpperCase()}`);
            toast = toast || `${app.name}`;
          }
          break;
        }
        case "LOCK_SYSTEM": {
          manualPause();
          handleLock();
          return true;
        }
      }

      if (toast) {
        showActionToast(toast);
        if (!meta?.silentConfirm) {
          setLatestReply(toast);
        }
        if (speakConfirm && !mutedRef.current) {
          speak(toast);
        }
      }
      return true;
    },
    [
      handleClearHud,
      handleClosePlayer,
      handleLock,
      handleStepPlaylist,
      handleThemeChange,
      manualPause,
      pushActivity,
      showActionToast,
      speak,
      stopSpeaking,
    ]
  );

  // Sync executeActionRef after every callback update
  useEffect(() => {
    executeActionRef.current = executeAppAction;
  }, [executeAppAction]);
  executeActionRef.current = executeAppAction;

  const submitCommand = useCallback(
    async (
      rawText: string,
      options?: { fromVoice?: boolean; forcedTool?: CapabilityType | null }
    ) => {
      const currentAttachment = attachedFileRef.current;
      const activeForcedTool =
        options?.forcedTool !== undefined ? options.forcedTool : forcedToolRef.current;
      const incoming = rawText.trim();

      if (!incoming && !currentAttachment) return;

      const defaultPromptForFile = currentAttachment
        ? currentAttachment.kind === "audio"
          ? "Transcribe this audio"
          : "Extract text and describe this image"
        : "";
      const rawCommand = incoming || defaultPromptForFile;

      // 1. Instant Local Command Engine — executes in ~0ms BEFORE Gemini/capability router
      if (!activeForcedTool && incoming) {
        const localMatch = routeLocalCommand(incoming, {
          isMediaActive: Boolean(currentVideoRef.current),
          isInterim: false,
        });
        if (localMatch) {
          const now = Date.now();
          const lastFired = lastActionTimeRef.current[localMatch.action] ?? 0;
          if (options?.fromVoice && now - lastFired < 1200) {
            return;
          }
          lastActionTimeRef.current[localMatch.action] = now;
          setInputText("");
          setLastUserTranscript(incoming);
          const confirmText =
            containsMalayalam(incoming) || voiceLangRef.current === "ml-IN"
              ? localMatch.confirmationMl
              : localMatch.confirmationEn;
          executeActionRef.current(localMatch.action, localMatch.payload, {
            source: "local",
            elapsedMs: localMatch.elapsedMs,
            confirmText,
          });
          return;
        }
      }

      // 2. Media Command Mode Guard — while music/video plays, ignore stray lyrics/chatter
      let command = rawCommand;
      if (options?.fromVoice && currentVideoRef.current && incoming) {
        const wake = extractWakeWord(incoming);
        if (!wake.hasWakeWord || !wake.stripped) {
          return; // Silent ignore: do NOT send random song lyrics to Gemini
        }
        command = wake.stripped;
      }

      if (isThinkingRef.current) return;

      const token = sessionTokenRef.current;
      if (!token) {
        setApiError("Session expired. Please unlock N.O.V.A. again.");
        handleLock();
        return;
      }

      const capability = detectCapability(command, currentAttachment, activeForcedTool);
      const isMl = containsMalayalam(command) || voiceLangRef.current === "ml-IN";

      stopSpeaking();
      clearVoiceError();
      setApiError(null);
      setSearchNotice(null);
      setInputText("");
      setLastUserTranscript(
        currentAttachment ? `${command} [${currentAttachment.name}]` : command
      );
      isThinkingRef.current = true;
      setIsThinking(true);
      pushActivity("ROUTE", `${capability} · ${command.slice(0, 22)}`);

      const userMessage: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        text: currentAttachment ? `${command} (${currentAttachment.name})` : command,
        timestamp: formatMessageTime(new Date()),
      };

      const historyPayload = messagesRef.current.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setMessages((prev) => [...prev, userMessage]);

      // Clear one-shot tool override & attachment right as execution begins
      if (options?.forcedTool === undefined && forcedToolRef.current) {
        setForcedTool(null);
        forcedToolRef.current = null;
      }

      // 3. Multimodal / Capability Execution Branch (Image, Edit, Upscale, Remove BG, TTS, Music, STT, OCR, Translate)
      if (capability !== "CHAT" && capability !== "SEARCH") {
        // Open Output Studio immediately so async progress bar is visible
        setPanelMode("studio");
        setPanelOpen(true);
        try {
          const artifact = await executeCapability({
            prompt: command,
            capability,
            lang: voiceLangRef.current,
            sessionToken: token,
            attachedFile: currentAttachment,
            sourceImageRef: lastImageRef.current,
            history: historyPayload,
            onLog: pushActivity,
            onProgress: setProgressLabel,
          });

          if (currentAttachment) {
            clearAttachedFile();
          }

          pushArtifact(artifact, true);

          if (artifact.type === "error") {
            const errSummary =
              artifact.text || `${capability} request failed. Check Output Studio for details.`;
            setLatestReply(errSummary);
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                text: errSummary,
                timestamp: formatMessageTime(new Date()),
              },
            ]);
            pushActivity("ERROR", `${capability} FAILED`);
          } else if (artifact.type === "image") {
            const confirmMsg = isMl
              ? `${artifact.provider} ഉപയോഗിച്ച് ചിത്രം തയ്യാറായി, ആകാശ്.`
              : `Image ready via ${artifact.provider}, Akash.`;
            setLatestReply(confirmMsg);
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                text: confirmMsg,
                timestamp: formatMessageTime(new Date()),
              },
            ]);
            playHudChime("notify", muted);
            pushActivity("MEDIA", `IMAGE READY (${artifact.provider.toUpperCase()})`);
            if (!currentVideoRef.current) speak(confirmMsg);
          } else if (artifact.type === "audio") {
            const confirmMsg = isMl
              ? `${artifact.provider} ഓഡിയോ Output Studio-യിൽ തയ്യാറാണ്, ആകാശ്.`
              : `Audio clip ready in Output Studio via ${artifact.provider}, Akash.`;
            setLatestReply(confirmMsg);
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                text: confirmMsg,
                timestamp: formatMessageTime(new Date()),
              },
            ]);
            pushActivity("MEDIA", `AUDIO READY (${artifact.provider.toUpperCase()})`);
            // Do NOT talk over generated TTS/Music audio
          } else {
            const textOut = artifact.text?.trim() || "Output ready in Studio, Akash.";
            setLatestReply(textOut);
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                text: textOut,
                timestamp: formatMessageTime(new Date()),
              },
            ]);
            playHudChime("notify", muted);
            pushActivity("REPLY", `${capability} COMPLETE`);
            if (!currentVideoRef.current) {
              speak(textOut.length > 260 ? textOut.slice(0, 260) : textOut);
            }
          }
          return;
        } catch (err) {
          if (currentAttachment) {
            clearAttachedFile();
          }
          const msg =
            err instanceof Error
              ? err.message
              : `Failed to execute ${capability}.`;
          setApiError(msg);
          pushActivity("ERROR", msg.slice(0, 28).toUpperCase());
          return;
        } finally {
          setProgressLabel(null);
          isThinkingRef.current = false;
          setIsThinking(false);
        }
      }

      if (currentAttachment) {
        clearAttachedFile();
      }

      try {
        // Always read the very latest saved keys from localStorage["nova_provider_config"] (no stale closures)
        const liveHubSettings = loadAiBrainHubSettings();
        hubSettingsRef.current = liveHubSettings;

        const data = await routeChatRequest(liveHubSettings, {
          message: command,
          lang: voiceLangRef.current,
          history: historyPayload,
          sessionToken: token,
          onLog: pushActivity,
        });

        setActiveBrain(data.telemetry);

        // Song / Video Playback Intent via YouTube Data API v3
        if (data.playIntent && data.youtubeQuery) {
          const ytKey = youtubeKeyRef.current || getSavedYouTubeApiKey().key;
          const isMl = containsMalayalam(command) || voiceLangRef.current === "ml-IN";

          if (!ytKey) {
            const promptMsg = isMl
              ? "പാട്ടുകളും വീഡിയോകളും പ്ലേ ചെയ്യാൻ Settings-ൽ നിങ്ങളുടെ YouTube Data API v3 Key ചേർക്കുക, ആകാശ്."
              : "Please add your YouTube Data API v3 key in Settings so I can play songs and videos directly for you, Akash.";
            setLatestReply(promptMsg);
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                text: promptMsg,
                timestamp: formatMessageTime(new Date()),
              },
            ]);
            setSettingsTab("youtube");
            setSettingsPromptReason(
              "Add your YouTube Data API v3 key below to enable instant in-app song and video playback."
            );
            setSettingsOpen(true);
            pushActivity("SETUP", "YOUTUBE KEY REQUIRED");
            speak(promptMsg);
            return;
          }

          pushActivity("SEARCH", "FETCHING YOUTUBE STREAM...");
          try {
            const videos = await searchYouTubeVideos(data.youtubeQuery, ytKey);
            if (videos.length === 0) {
              const noneMsg = isMl
                ? `"${data.youtubeQuery}" എന്നതിനായി പ്ലേ ചെയ്യാവുന്ന വീഡിയോകൾ ലഭിച്ചില്ല, ആകാശ്.`
                : `I couldn't find embeddable YouTube videos for "${data.youtubeQuery}", Akash.`;
              setLatestReply(noneMsg);
              setApiError(noneMsg);
              pushActivity("ERROR", "NO YOUTUBE RESULTS");
              speak(noneMsg);
              return;
            }

            const firstVideo = videos[0];
            const confirmMsg = isMl
              ? `${firstVideo.title} ഇപ്പോൾ പ്ലേ ചെയ്യുകയാണ്, ആകാശ്.`
              : `Playing ${firstVideo.title} now, Akash.`;

            playlistRef.current = videos;
            currentIndexRef.current = 0;
            setVideoResults(videos);
            setCurrentVideoIndex(0);
            setPanelMode("videos");
            setPanelQuery(data.youtubeQuery);
            setPanelOpen(true);
            setLatestReply(confirmMsg);
            setMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                text: confirmMsg,
                timestamp: formatMessageTime(new Date()),
                cardsCount: videos.length,
              },
            ]);

            playHudChime("notify", muted);
            startVideoPlayback(firstVideo, true);
            return;
          } catch (ytErr) {
            const ytMsg =
              ytErr instanceof Error
                ? ytErr.message
                : "Failed to search YouTube Data API v3.";
            setApiError(ytMsg);
            pushActivity("ERROR", "YOUTUBE API ERROR");
            if (/400|403|key/i.test(ytMsg)) {
              setSettingsPromptReason(
                "Please verify that your YouTube Data API v3 key is valid and enabled in Google Cloud Console."
              );
            }
            return;
          }
        }

        // Standard Reply / News / Articles / Research Flow + AI Action Bridge
        const rawReply =
          data.reply?.trim() ||
          "Request processed, Akash. Let me know what you need next.";
        const parsedReply = parseAiActionTag(rawReply);
        const bridgedAction =
          (data.action as NovaAppAction | null | undefined) || parsedReply.action;
        const replyText = parsedReply.cleanText || rawReply;
        const cards = Array.isArray(data.cards) ? data.cards : [];

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: replyText,
            timestamp: formatMessageTime(new Date()),
            cardsCount: cards.length > 0 ? cards.length : undefined,
          },
        ]);
        setLatestReply(replyText);

        if (data.notice) {
          setSearchNotice(data.notice);
        }

        if (bridgedAction) {
          executeAppAction(bridgedAction, undefined, {
            source: "ai",
            silentConfirm: true,
          });
        }

        const codeArtifact = extractCodeArtifactFromReply(
          replyText,
          data.telemetry.label,
          data.telemetry.model,
          command
        );
        if (codeArtifact) {
          pushArtifact(codeArtifact, false);
        }

        if (cards.length > 0 && codeArtifact) {
          setPanelCards(cards);
          setPanelQuery(command);
          setPanelMode("studio");
          setPanelOpen(true);
          pushActivity("FEED", `${cards.length} SOURCES + CODE READY`);
          playHudChime("notify", muted);
        } else if (cards.length > 0) {
          setPanelMode("articles");
          setPanelCards(cards);
          setPanelQuery(command);
          setPanelOpen(true);
          pushActivity("FEED", `${cards.length} SOURCES LOADED`);
          playHudChime("notify", muted);
        } else if (codeArtifact) {
          setPanelQuery(command);
          setPanelMode("studio");
          setPanelOpen(true);
          pushActivity("STUDIO", `CODE READY (${(codeArtifact.language || "TEXT").toUpperCase()})`);
          playHudChime("notify", muted);
        } else if (!bridgedAction) {
          pushActivity("REPLY", "RESPONSE TRANSMITTED");
        }

        if (!currentVideoRef.current || bridgedAction === "CLOSE_PLAYER") {
          speak(replyText);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Network error while contacting N.O.V.A. core.";
        if (msg === "SESSION_EXPIRED") {
          setApiError("Session expired. Please unlock N.O.V.A. again.");
          handleLock();
          return;
        }
        setApiError(msg);
        pushActivity("ERROR", msg.slice(0, 28).toUpperCase());
      } finally {
        isThinkingRef.current = false;
        setIsThinking(false);
      }
    },
    [
      clearAttachedFile,
      clearVoiceError,
      executeAppAction,
      handleLock,
      muted,
      pushActivity,
      pushArtifact,
      speak,
      startVideoPlayback,
      stopSpeaking,
    ]
  );

  submitCommandRef.current = submitCommand;

  const handleUnlocked = useCallback(
    (token: string) => {
      window.sessionStorage.setItem(SESSION_UNLOCKED_KEY, "true");
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      setSessionToken(token);
      setHandsFreeEnabled(true);
      shouldGreetRef.current = true;
      pushActivity("AUTH", "ACCESS GRANTED — AKASH");
      playHudChime("unlock", muted);
      setAuthPhase("booting");
    },
    [muted, pushActivity]
  );

  const handleBootComplete = useCallback(() => {
    setAuthPhase("unlocked");
    pushActivity("VOICE", `HANDS-FREE (${voiceLangRef.current.toUpperCase()})`);
    if (shouldGreetRef.current) {
      shouldGreetRef.current = false;
      speak("Identity verified. Welcome back, Akash. Continuous listening is now active.");
    }
  }, [pushActivity, speak]);

  const handleMicPauseToggle = useCallback(() => {
    clearVoiceError();
    setApiError(null);
    if (handsFreeEnabled) {
      setHandsFreeEnabled(false);
      manualPause();
      pushActivity("VOICE", "MICROPHONE PAUSED");
    } else {
      setHandsFreeEnabled(true);
      manualResume();
      pushActivity("VOICE", "MICROPHONE RESUMED");
    }
  }, [clearVoiceError, handsFreeEnabled, manualPause, manualResume, pushActivity]);

  const handleOrbClick = useCallback(() => {
    playSfx("lock", { sfxEnabled, muted });
    if (isSpeaking) {
      stopSpeaking();
      if (handsFreeEnabled) manualResume();
      return;
    }
    if (!isThinkingRef.current) {
      handleMicPauseToggle();
    }
  }, [handleMicPauseToggle, handsFreeEnabled, isSpeaking, manualResume, muted, sfxEnabled, stopSpeaking]);

  const handleTogglePerfMode = useCallback(() => {
    setPerfMode((prev) => {
      const next = prev === "3d" ? "2d" : "3d";
      try {
        window.localStorage.setItem(PERF_MODE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      playSfx("tick", { sfxEnabled, muted });
      pushActivity("HUD", next === "3d" ? "CORE: 3D FULL MODE" : "CORE: LITE 2D MODE");
      showActionToast(next === "3d" ? "3D Core ON" : "Lite 2D Mode");
      return next;
    });
  }, [muted, pushActivity, sfxEnabled, showActionToast]);

  const handleToggleSfx = useCallback(() => {
    setSfxEnabled((prev) => {
      const next = !prev;
      saveSfxEnabled(next);
      if (next) playSfx("notify", { sfxEnabled: true, muted });
      pushActivity("AUDIO", next ? "HUD SFX ON" : "HUD SFX OFF");
      showActionToast(next ? "SFX On" : "SFX Off");
      return next;
    });
  }, [muted, pushActivity, showActionToast]);

  const handleAirGesture = useCallback(
    (gesture: AirGesture) => {
      playSfx("gesture", { sfxEnabled, muted });
      switch (gesture) {
        case "OPEN_PALM":
          if (!handsFreeRef.current) {
            setHandsFreeEnabled(true);
            manualResume();
          }
          showActionToast("Palm: Command ready");
          pushActivity("GESTURE", "OPEN PALM -> READY");
          break;
        case "PINCH":
          if (currentVideoRef.current) {
            const nowPaused = mediaPlayerRef.current?.togglePlayPause();
            isPlayingRef.current = !nowPaused;
            showActionToast(nowPaused ? "Pinch: Paused" : "Pinch: Playing");
            pushActivity("GESTURE", nowPaused ? "PINCH -> PAUSE" : "PINCH -> RESUME");
          } else {
            handleMicPauseToggle();
            showActionToast("Pinch: Mic toggled");
            pushActivity("GESTURE", "PINCH -> MIC TOGGLE");
          }
          break;
        case "SWIPE_RIGHT":
          if (currentVideoRef.current && playlistRef.current.length > 1) {
            executeActionRef.current("NEXT_VIDEO", undefined, { source: "key" });
          } else {
            const order: StudioTab[] = ["ALL", "MEDIA", "SEARCH", "FILES/CODE"];
            setStudioTab((prev) => order[(order.indexOf(prev) + 1) % order.length]);
            setPanelOpen(true);
            showActionToast("Swipe: Next tab");
            pushActivity("GESTURE", "SWIPE RIGHT -> NEXT TAB");
          }
          break;
        case "SWIPE_LEFT":
          if (currentVideoRef.current && playlistRef.current.length > 1) {
            executeActionRef.current("PREV_VIDEO", undefined, { source: "key" });
          } else {
            const order: StudioTab[] = ["ALL", "MEDIA", "SEARCH", "FILES/CODE"];
            setStudioTab((prev) => order[(order.indexOf(prev) - 1 + order.length) % order.length]);
            setPanelOpen(true);
            showActionToast("Swipe: Prev tab");
            pushActivity("GESTURE", "SWIPE LEFT -> PREV TAB");
          }
          break;
        case "THUMBS_OR_PEACE": {
          const themes: HudTheme[] = ["cyan", "gold", "crimson"];
          const next = themes[(themes.indexOf(hudTheme) + 1) % themes.length];
          handleThemeChange(next);
          showActionToast(`Theme: ${next.toUpperCase()}`);
          pushActivity("GESTURE", `THEME -> ${next.toUpperCase()}`);
          break;
        }
        case "CLOSED_FIST":
          stopSpeaking();
          setMuted(true);
          showActionToast("Fist: Muted");
          pushActivity("GESTURE", "CLOSED FIST -> MUTE");
          break;
      }
    },
    [
      handleMicPauseToggle,
      handleThemeChange,
      hudTheme,
      manualResume,
      muted,
      pushActivity,
      sfxEnabled,
      showActionToast,
      stopSpeaking,
    ]
  );

  // Global keyboard shortcuts (disabled while typing inside any input/textarea/editable element)
  useEffect(() => {
    if (authPhase !== "unlocked") return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === "Escape") {
        if (settingsOpenRef.current) {
          executeActionRef.current("CLOSE_SETTINGS", undefined, { source: "key" });
        } else if (logOpenRef.current) {
          setLogOpen(false);
        } else if (currentVideoRef.current) {
          executeActionRef.current("CLOSE_PLAYER", undefined, { source: "key" });
        }
        return;
      }

      if (e.code === "Space" && currentVideoRef.current && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const nowPaused = mediaPlayerRef.current?.togglePlayPause();
        isPlayingRef.current = !nowPaused;
        const actionName = nowPaused ? "PAUSE_PLAYER" : "RESUME_PLAYER";
        setLastActionLabel(`ACTION: ${actionName} · 0ms`);
        pushActivity("ACTION", `${actionName} (shortcut)`);
        showActionToast(nowPaused ? "Paused" : "Resumed");
        return;
      }

      if (e.key === "ArrowRight" && currentVideoRef.current && playlistRef.current.length > 1) {
        e.preventDefault();
        executeActionRef.current("NEXT_VIDEO", undefined, { source: "key" });
        return;
      }

      if (e.key === "ArrowLeft" && currentVideoRef.current && playlistRef.current.length > 1) {
        e.preventDefault();
        executeActionRef.current("PREV_VIDEO", undefined, { source: "key" });
        return;
      }

      if ((e.key === "d" || e.key === "D") && currentVideoRef.current && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleDuckAndCommand();
        return;
      }

      if ((e.key === "m" || e.key === "M") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleMicPauseToggle();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authPhase, handleDuckAndCommand, handleMicPauseToggle, pushActivity, showActionToast]);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const mime = (file.type || "").toLowerCase();
      const isImage = mime.startsWith("image/");
      const isAudio = mime.startsWith("audio/");
      if (!isImage && !isAudio) {
        setApiError("Only image or audio files are supported.");
        e.target.value = "";
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        setApiError("Attached file is too large (max 12 MB).");
        e.target.value = "";
        return;
      }
      setApiError(null);
      const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
      setAttachedFile((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return {
          name: file.name,
          mimeType: file.type || (isImage ? "image/png" : "audio/mpeg"),
          kind: isImage ? "image" : "audio",
          file,
          previewUrl,
        };
      });
      pushActivity("ATTACH", `${isImage ? "IMAGE" : "AUDIO"}: ${file.name.slice(0, 18)}`);
    },
    [pushActivity]
  );

  const handleTransformImage = useCallback(
    async (action: "UPSCALE" | "REMOVE_BG", artifact: NovaArtifact) => {
      const source = artifact.dataUri || artifact.url;
      const token = sessionTokenRef.current;
      if (!source || !token || isThinkingRef.current) return;

      isThinkingRef.current = true;
      setIsThinking(true);
      setPanelMode("studio");
      setPanelOpen(true);
      pushActivity("MEDIA", `${action} STARTED`);

      try {
        const result = await executeCapability({
          prompt: `${action === "UPSCALE" ? "Upscale" : "Remove background"}: ${artifact.prompt}`,
          capability: action,
          lang: voiceLangRef.current,
          sessionToken: token,
          sourceImageRef: source,
          history: [],
          onLog: pushActivity,
          onProgress: setProgressLabel,
        });
        pushArtifact(result, true);
        if (result.type === "image") {
          playHudChime("notify", muted);
          pushActivity("MEDIA", `${action} COMPLETE`);
        } else {
          pushActivity("ERROR", `${action} FAILED`);
        }
      } finally {
        setProgressLabel(null);
        isThinkingRef.current = false;
        setIsThinking(false);
      }
    },
    [muted, pushActivity, pushArtifact]
  );

  const handleTryProxyMode = useCallback(() => {
    const cur = loadAiBrainHubSettings();
    const next = { ...cur, connectionMode: "proxy" as const };
    saveAiBrainHubSettings(next);
    setHubSettings(next);
    hubSettingsRef.current = next;
    pushActivity("ROUTER", "SWITCHED TO NETLIFY PROXY MODE");
    showActionToast("Proxy mode enabled");
  }, [pushActivity, showActionToast]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() && !attachedFileRef.current) return;
    submitCommand(inputText, { fromVoice: false });
  };

  if (authPhase === "checking") {
    return (
      <div className="flex min-h-screen w-full items-center justify-center nova-grid-bg">
        <div
          className="h-12 w-12 rounded-full border animate-nova-spin-fast"
          style={{
            borderColor: "rgba(var(--nova-accent-rgb), 0.3)",
            borderTopColor: "var(--nova-accent)",
          }}
        />
      </div>
    );
  }

  if (authPhase === "locked") {
    return <LockScreen onUnlocked={handleUnlocked} />;
  }

  if (authPhase === "booting") {
    return <BootSequence onComplete={handleBootComplete} />;
  }

  const activeError = apiError || voiceError;
  const activeTranscript = isListening ? interimTranscript : lastUserTranscript;
  const quietNotice = ttsNotice || searchNotice;
  const hasSavedResults =
    panelMode === "videos"
      ? videoResults.length > 0
      : panelMode === "studio"
        ? artifacts.length > 0 || panelCards.length > 0
        : panelCards.length > 0 || artifacts.length > 0;
  const savedCount =
    panelMode === "videos"
      ? videoResults.length
      : panelMode === "studio"
        ? artifacts.length + panelCards.length
        : panelCards.length + artifacts.length;

  return (
    <MotionConfig reducedMotion="user">
    <div
      className={`relative flex h-screen w-full flex-col overflow-hidden nova-grid-bg text-[var(--nova-text)] ${
        mediaFocusMode ? "nova-media-focus" : ""
      }`}
    >
      {/* Subtle theme-adaptive ambient particle field (pauses automatically in Lite or Media Focus mode) */}
      <AmbientParticles accentRgb={accentRgb} paused={mediaFocusMode || perfMode === "2d"} />

      {/* Subtle viewport corner reticle brackets */}
      <div className="pointer-events-none fixed inset-4 hidden sm:block" aria-hidden="true">
        <div className="absolute left-0 top-0 h-6 w-6 border-l border-t border-[rgba(var(--nova-accent-rgb),0.28)]" />
        <div className="absolute right-0 top-0 h-6 w-6 border-r border-t border-[rgba(var(--nova-accent-rgb),0.28)]" />
        <div className="absolute bottom-0 left-0 h-6 w-6 border-b border-l border-[rgba(var(--nova-accent-rgb),0.28)]" />
        <div className="absolute bottom-0 right-0 h-6 w-6 border-b border-r border-[rgba(var(--nova-accent-rgb),0.28)]" />
      </div>

      {/* Top Navigation Bar */}
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[rgba(var(--nova-accent-rgb),0.14)] bg-[rgba(4,11,20,0.82)] px-4 sm:px-7">
        <div
          className="shrink-0 whitespace-nowrap text-xl font-semibold tracking-[0.22em] text-[var(--nova-text)]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          N.O.V.A.
        </div>

        {/* Strictly Isolated 1s Clock (never re-renders App or YouTube iframe) */}
        <HudClock />

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Live Active AI Brain Badge & Quick-Switch Popover */}
          <ActiveBrainBadge
            telemetry={activeBrain}
            routingMode={hubSettings.routingMode}
            autoProfile={hubSettings.autoProfile}
            onSelectProfile={(profile: AutoProfile) => {
              const next: AiBrainHubSettings = {
                ...hubSettingsRef.current,
                routingMode: "auto",
                autoProfile: profile,
              };
              setHubSettings(next);
              hubSettingsRef.current = next;
              saveAiBrainHubSettings(next);
              pushActivity("ROUTER", `PROFILE: ${profile.toUpperCase()}`);
            }}
            onOpenBrainHub={() => {
              setSettingsTab("brain");
              setSettingsPromptReason(null);
              setSettingsOpen(true);
            }}
          />

          {/* 3-Dot HUD Color Theme Switcher */}
          <ThemeSwitcher theme={hudTheme} onChange={handleThemeChange} />

          {/* Performance Toggle: 3D Full / Lite 2D Mode */}
          <button
            type="button"
            onClick={handleTogglePerfMode}
            aria-label={perfMode === "3d" ? "Switch to Lite 2D core" : "Switch to 3D Arc-Reactor core"}
            title={perfMode === "3d" ? "3D Full Mode (click for Lite 2D)" : "Lite 2D Mode (click for 3D Full)"}
            className={`hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 font-mono text-[10px] font-semibold tracking-wider transition-colors md:flex ${
              perfMode === "3d"
                ? "border-[rgba(var(--nova-accent-rgb),0.55)] bg-[rgba(var(--nova-accent-rgb),0.16)] text-[var(--nova-accent)]"
                : "border-[rgba(140,165,180,0.35)] bg-[rgba(7,19,32,0.8)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)]"
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>{perfMode === "3d" ? "3D" : "2D"}</span>
          </button>

          {/* Futuristic HUD SFX On/Off Toggle */}
          <button
            type="button"
            onClick={handleToggleSfx}
            aria-label={sfxEnabled ? "Disable HUD sound effects" : "Enable HUD sound effects"}
            title={sfxEnabled ? "HUD SFX On" : "HUD SFX Off"}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              sfxEnabled
                ? "border-[rgba(var(--nova-accent-rgb),0.4)] bg-[rgba(var(--nova-accent-rgb),0.1)] text-[var(--nova-accent)] hover:border-[var(--nova-accent)]"
                : "border-[rgba(140,165,180,0.35)] bg-[rgba(7,19,32,0.8)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)]"
            }`}
          >
            {sfxEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          {/* Optional Webcam Air-Gesture Toggle (default OFF; lazy-loads MediaPipe only on click) */}
          <button
            type="button"
            onClick={() => {
              setGesturesEnabled((prev) => {
                const next = !prev;
                playSfx("tick", { sfxEnabled, muted });
                pushActivity("GESTURE", next ? "REQUESTING CAMERA..." : "AIR-GESTURES OFF");
                return next;
              });
            }}
            aria-label={gesturesEnabled ? "Disable air gestures" : "Enable webcam air gestures"}
            title={gesturesEnabled ? "Air Gestures Active (click to release camera)" : "Enable Webcam Air Gestures"}
            className={`hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 font-mono text-[10px] font-semibold tracking-wider transition-colors sm:flex ${
              gesturesEnabled
                ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.24)] text-white"
                : "border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(var(--nova-accent-rgb),0.06)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)] hover:text-[var(--nova-text)]"
            }`}
          >
            <Hand className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span>GESTURES</span>
          </button>

          {!panelOpen && hasSavedResults && (
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="hidden items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(var(--nova-accent-rgb),0.06)] px-3 py-2 text-xs font-medium text-[var(--nova-text)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.16)] sm:flex"
            >
              <PanelRightOpen className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
              <span>
                {panelMode === "videos"
                  ? "Videos"
                  : panelMode === "studio"
                    ? "Studio"
                    : "Feed"}{" "}
                ({savedCount})
              </span>
            </button>
          )}

          {/* Prominent Glowing API KEYS Button */}
          <button
            type="button"
            onClick={() => {
              setSettingsTab("brain");
              setSettingsPromptReason(null);
              setSettingsOpen(true);
            }}
            aria-label="Open API Keys"
            title="Configure API Keys (YouTube + 7 AI Brains)"
            className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.18)] px-2.5 font-mono text-[11px] font-semibold tracking-wider text-white shadow-[0_0_12px_rgba(var(--nova-accent-rgb),0.32)] transition-colors hover:bg-[rgba(var(--nova-accent-rgb),0.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span>API KEYS</span>
          </button>

          {/* Settings Button (opens same all-keys scrollable modal) */}
          <button
            type="button"
            onClick={() => {
              setSettingsTab("brain");
              setSettingsPromptReason(null);
              setSettingsOpen(true);
            }}
            aria-label="Open settings"
            title="Settings (API Keys & AI Brain Hub)"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[rgba(var(--nova-accent-rgb),0.38)] bg-[rgba(var(--nova-accent-rgb),0.08)] text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)]"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              manualPause();
              stopSpeaking();
              handleLock();
            }}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.38)] bg-[rgba(var(--nova-accent-rgb),0.08)] px-3 py-2 text-xs font-medium tracking-wide text-[var(--nova-text)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)]"
          >
            <Lock className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span className="hidden sm:inline">Lock System</span>
          </button>
        </div>
      </header>

      {/* Main Dynamic Workspace */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col px-4 py-2 sm:px-7 lg:flex-row lg:items-center lg:gap-6">
        <section
          aria-label="N.O.V.A. Core Assistant"
          className={`flex min-h-0 flex-1 flex-col items-center justify-center transition-transform duration-300 ${
            panelOpen ? "lg:max-w-[54%]" : "mx-auto w-full max-w-3xl"
          }`}
        >
          {/* Orb + Status + Live Transcript (shown when no expanded player occupies center) */}
          {(!activeVideo || playerMinimized) && (
            <>
              {perfMode === "3d" ? (
                <NovaCoreOrb3D
                  state={novaState}
                  micLevel={micLevel}
                  speechLevel={speechLevel}
                  accentRgb={accentRgb}
                  paused={mediaFocusMode}
                  compact={panelOpen}
                  onOrbClick={handleOrbClick}
                />
              ) : (
                <NovaCoreOrb
                  state={novaState}
                  micLevel={micLevel}
                  speechLevel={speechLevel}
                  accentRgb={accentRgb}
                  paused={mediaFocusMode}
                  compact={panelOpen}
                  onOrbClick={handleOrbClick}
                />
              )}

              {/* Status Bar directly under the Orb */}
              <div className="mt-2 flex w-full max-w-xl flex-col items-center gap-2 px-2">
                <p
                  className={`text-center font-mono text-xs tracking-[0.2em] transition-colors duration-200 sm:text-[13px] ${
                    activeError
                      ? "text-rose-400"
                      : novaState === "thinking"
                        ? "text-[var(--nova-amber)]"
                        : novaState === "listening" || novaState === "speaking" || handsFreeEnabled
                          ? "text-[var(--nova-accent)]"
                          : "text-[var(--nova-muted)]"
                  }`}
                >
                  {getStatusLabel(
                    novaState,
                    Boolean(activeError),
                    effectiveRecognitionLang,
                    handsFreeEnabled,
                    Boolean(activeVideo)
                  )}
                </p>

                {/* Live Heard Debug Pill directly on HUD */}
                {(liveHeard || lastActionLabel) && (
                  <div className="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.24)] bg-[rgba(4,14,24,0.84)] px-3 py-1 font-mono text-[10px] tracking-[0.06em]">
                    {liveHeard && (
                      <span className="max-w-[260px] truncate text-[var(--nova-text)]/90">
                        HEARD: &ldquo;{liveHeard}&rdquo;
                      </span>
                    )}
                    {lastActionLabel && (
                      <span className="shrink-0 text-[var(--nova-accent)]">
                        {lastActionLabel}
                      </span>
                    )}
                  </div>
                )}

                {activeError && (
                  <div
                    role="alert"
                    className="flex w-full items-start justify-between gap-2.5 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3.5 py-2 text-left text-xs leading-relaxed text-rose-100"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <span>{activeError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setApiError(null);
                        clearVoiceError();
                      }}
                      aria-label="Dismiss error"
                      className="shrink-0 rounded p-0.5 text-rose-300 hover:bg-rose-500/20 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Live Transcript + N.O.V.A. Reply */}
              <div className="mt-2.5 w-full max-w-xl space-y-2 px-2 text-center">
                {activeTranscript && (
                  <div className="rounded-lg border border-[rgba(var(--nova-accent-rgb),0.2)] bg-[rgba(4,14,24,0.72)] px-4 py-1.5 text-center">
                    <p className="font-mono text-[10px] tracking-[0.18em] text-[var(--nova-muted)]">
                      {isListening ? "HEARING NOW" : "YOU SAID"}
                    </p>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--nova-text)]">
                      &ldquo;{activeTranscript}&rdquo;
                    </p>
                  </div>
                )}

                <div className="rounded-lg border border-[rgba(var(--nova-accent-rgb),0.22)] bg-[rgba(4,12,22,0.82)] px-4 py-2.5 text-center">
                  <p className="font-mono text-[10px] tracking-[0.18em] text-[var(--nova-accent)]/80">
                    N.O.V.A.
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--nova-text)]/95 sm:text-[15px]">
                    {isThinking
                      ? voiceLang === "ml-IN"
                        ? "ചിന്തിക്കുന്നു..."
                        : "Processing your command..."
                      : latestReply}
                  </p>
                </div>

                {quietNotice && !activeError && (
                  <p className="text-[11px] leading-relaxed text-[var(--nova-muted)]">
                    {quietNotice}
                  </p>
                )}
              </div>
            </>
          )}

          {/* Status line when full media player is expanded */}
          {activeVideo && !playerMinimized && (
            <div className="order-2 mt-3 w-full max-w-xl space-y-2 pb-1 text-center">
              <p
                className={`text-center font-mono text-xs tracking-[0.18em] ${
                  activeError ? "text-rose-400" : "text-[var(--nova-accent)]"
                }`}
              >
                {getStatusLabel(
                  novaState,
                  Boolean(activeError),
                  effectiveRecognitionLang,
                  handsFreeEnabled,
                  Boolean(activeVideo)
                )}
              </p>
              {activeError && (
                <div
                  role="alert"
                  className="flex w-full items-start justify-between gap-2.5 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3.5 py-2 text-left text-xs text-rose-100"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{activeError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setApiError(null);
                      clearVoiceError();
                    }}
                    aria-label="Dismiss error"
                    className="shrink-0 rounded p-0.5 text-rose-300 hover:bg-rose-500/20"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Action Toast / Connected App Launch Card */}
          {(actionToast || launchAppCard) && (
            <div className="order-3 mt-2 flex flex-wrap items-center justify-center gap-2">
              {actionToast && (
                <span className="rounded-md border border-[rgba(var(--nova-accent-rgb),0.45)] bg-[rgba(4,14,24,0.92)] px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] text-[var(--nova-accent)]">
                  {actionToast.toUpperCase()}
                </span>
              )}
              {launchAppCard && (
                <a
                  href={launchAppCard.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setLaunchAppCard(null)}
                  className="flex items-center gap-1.5 rounded-md border border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.14)] px-3 py-1 text-xs font-medium text-[var(--nova-text)] transition-colors hover:bg-[rgba(var(--nova-accent-rgb),0.26)]"
                >
                  <span>Open {launchAppCard.name}</span>
                  <ExternalLink className="h-3 w-3 text-[var(--nova-accent)]" />
                </a>
              )}
            </div>
          )}

          {/* Strictly Memoized Single-Mount Holographic Media Player (unmounts completely on Close for hard stop!) */}
          {activeVideo && (
            <HolographicMediaPlayer
              ref={mediaPlayerRef}
              video={activeVideo}
              minimized={playerMinimized}
              panelOpen={panelOpen}
              hasPrev={videoResults.length > 1}
              hasNext={videoResults.length > 1}
              commandModeActive={handsFreeEnabled}
              isListening={isListening}
              heardText={liveHeard}
              lastActionLabel={lastActionLabel}
              fastEnInEnabled={fastEnInDuringMusic}
              onToggleFastEnIn={(enabled) => {
                setFastEnInDuringMusic(enabled);
                pushActivity(
                  "VOICE",
                  enabled ? "MUSIC MODE: EN-IN FAST ON" : `MUSIC MODE: ${voiceLangRef.current.toUpperCase()}`
                );
              }}
              onDuckAndCommand={handleDuckAndCommand}
              onToggleMinimize={handleTogglePlayerMinimize}
              onPrev={handlePrevVideo}
              onNext={handleNextVideo}
              onClose={handleClosePlayer}
            />
          )}
        </section>

        {/* Right-Hand Holographic Output Studio / Side Panel */}
        <AnimatePresence>
          {panelOpen && (
            <div className="fixed inset-x-3 bottom-28 top-20 z-30 lg:static lg:inset-auto lg:h-[calc(100%-1rem)] lg:w-[46%] lg:max-w-[540px] lg:shrink-0">
              <HolographicSidePanel
                mode={panelMode}
                cards={panelCards}
                videos={videoResults}
                artifacts={artifacts}
                progressLabel={progressLabel}
                activeVideoId={activeVideo?.videoId}
                queryContext={panelQuery}
                activeTab={studioTab}
                onTabChange={setStudioTab}
                onSelectVideo={(video) => startVideoPlayback(video, true)}
                onTransformImage={handleTransformImage}
                onRegenerateImage={(prompt) => {
                  void submitCommand(prompt, { fromVoice: false, forcedTool: "IMAGE_GEN" });
                }}
                onTryProxyMode={handleTryProxyMode}
                onClear={() => {
                  setPanelOpen(false);
                  pushActivity("HUD", "SIDE PANEL CLOSED");
                }}
              />
            </div>
          )}
        </AnimatePresence>
      </main>

      {/* Left-Edge Connected Apps Dock */}
      <ConnectedAppsDock
        hidden={Boolean(activeVideo && !playerMinimized)}
        onLaunch={(app) => pushActivity("APP", `OPENED ${app.name.toUpperCase()}`)}
      />

      {/* Optional Lazy-Loaded Webcam Air-Gesture Preview (top-right corner, active only when toggled ON) */}
      <GestureController
        enabled={gesturesEnabled}
        onGesture={handleAirGesture}
        onDisable={() => {
          setGesturesEnabled(false);
          pushActivity("GESTURE", "CAMERA RELEASED");
        }}
        onLog={pushActivity}
      />

      {/* Bottom-Left Live System Activity Terminal (hidden when overlapping expanded video) */}
      <ActivityTerminal events={activityEvents} hidden={Boolean(activeVideo && !playerMinimized)} />

      {/* Bottom-Right Isolated Live News Mini Panel (auto-tucks into pill when video or Side Panel is open) */}
      <LiveNewsMiniPanel
        shouldAutoTuck={Boolean(panelOpen || activeVideo)}
        onLog={pushActivity}
      />

      {/* Optional Conversation Log Drawer */}
      <AnimatePresence>
        {logOpen && (
          <TranscriptDrawer
            key="transcript-drawer"
            messages={messages}
            onClose={() => setLogOpen(false)}
            onClearHistory={() => {
              setMessages([]);
              setLastUserTranscript("");
              pushActivity("HUD", "CONVERSATION LOG CLEARED");
              setLatestReply(
                voiceLang === "ml-IN"
                  ? "സംഭാഷണ ചരിത്രം മായ്ച്ചു, ആകാശ്. അടുത്ത നിർദ്ദേശത്തിനായി സജ്ജമാണ്."
                  : "Conversation log cleared, Akash. Ready for your next command."
              );
            }}
          />
        )}
      </AnimatePresence>

      {/* Settings Modal (AI Brain Hub + YouTube Data API v3 Key) */}
      <SettingsModal
        isOpen={settingsOpen}
        initialTab={settingsTab}
        promptReason={settingsPromptReason}
        sessionToken={sessionToken}
        onClose={() => setSettingsOpen(false)}
        onKeyChanged={(nextKey) => {
          setYoutubeApiKey(nextKey);
          setSettingsPromptReason(null);
          pushActivity("CONFIG", nextKey ? "YOUTUBE KEY SAVED" : "YOUTUBE KEY REMOVED");
        }}
        onHubSettingsChanged={(next) => {
          setHubSettings(next);
          hubSettingsRef.current = next;
          pushActivity("CONFIG", "AI BRAIN HUB SAVED");
        }}
        onLog={pushActivity}
        onSearchCardsPreview={(cards, query) => {
          setPanelMode("articles");
          setPanelCards(cards);
          setPanelQuery(query);
          setPanelOpen(true);
          pushActivity("FEED", `${cards.length} FREE.AI SOURCES LOADED`);
        }}
        onArtifactPreview={(artifact) => {
          pushArtifact(artifact, true);
          pushActivity(
            "MEDIA",
            artifact.type === "image"
              ? `TEST IMAGE READY (${artifact.provider.toUpperCase()})`
              : `TEST IMAGE NOTICE (${artifact.provider.toUpperCase()})`
          );
        }}
      />

      {/* Bottom Command Dock + Quick-Command Holographic Chips */}
      <footer className="relative z-20 shrink-0 px-4 pb-3.5 pt-1 sm:px-7">
        {/* Quick-Command Holographic Chips */}
        <div className="no-scrollbar mx-auto mb-2 flex w-full max-w-4xl items-center justify-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            disabled={isThinking}
            onClick={() => submitCommand(voiceLang === "ml-IN" ? "ഇന്നത്തെ പ്രധാന വാർത്തകൾ" : "Today's top news")}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(4,14,24,0.82)] px-3 py-1.5 text-[11px] font-medium text-[var(--nova-text)]/90 transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)] disabled:opacity-45"
          >
            <Newspaper className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span>Today&apos;s News</span>
          </button>

          <button
            type="button"
            disabled={isThinking}
            onClick={() =>
              submitCommand(
                voiceLang === "ml-IN"
                  ? "ട്രെൻഡിംഗ് മലയാളം പാട്ടുകൾ പ്ലേ ചെയ്യൂ"
                  : "Play trending songs"
              )
            }
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(4,14,24,0.82)] px-3 py-1.5 text-[11px] font-medium text-[var(--nova-text)]/90 transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)] disabled:opacity-45"
          >
            <Music className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span>Trending Songs</span>
          </button>

          <button
            type="button"
            disabled={isThinking}
            onClick={() => submitCommand("Latest tech news updates")}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(4,14,24,0.82)] px-3 py-1.5 text-[11px] font-medium text-[var(--nova-text)]/90 transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)] disabled:opacity-45"
          >
            <Cpu className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span>Tech Updates</span>
          </button>

          <button
            type="button"
            onClick={handleClearHud}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(4,14,24,0.82)] px-3 py-1.5 text-[11px] font-medium text-[var(--nova-text)]/90 transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
          >
            <Eraser className="h-3.5 w-3.5 text-[var(--nova-accent)]" />
            <span>Clear HUD</span>
          </button>
        </div>

        {/* Compact Universal Capability Tools Bar */}
        <div className="no-scrollbar mx-auto mb-1.5 flex w-full max-w-4xl items-center justify-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: null, label: "Auto", Icon: Sparkles },
              { id: "IMAGE_GEN", label: "Image", Icon: ImageIcon },
              { id: "MUSIC_GEN", label: "Music", Icon: Music2 },
              { id: "TTS", label: "TTS", Icon: AudioLines },
              { id: "OCR", label: "OCR", Icon: ScanText },
              { id: "TRANSLATE", label: "Translate", Icon: Languages },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = forcedTool === id;
            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setForcedTool(id);
                  forcedToolRef.current = id;
                  pushActivity("TOOL", id ? `LOCKED: ${id}` : "MODE: AUTO ROUTER");
                }}
                className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider transition-colors ${
                  active
                    ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.22)] text-white"
                    : "border-[rgba(var(--nova-accent-rgb),0.22)] bg-[rgba(4,14,24,0.72)] text-[var(--nova-muted)] hover:border-[rgba(var(--nova-accent-rgb),0.5)] hover:text-[var(--nova-text)]"
                }`}
              >
                <Icon className="h-2.5 w-2.5 text-[var(--nova-accent)]" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Attached File Preview Chip */}
        {attachedFile && (
          <div className="mx-auto mb-1.5 flex w-full max-w-4xl justify-center">
            <div className="flex max-w-full items-center gap-2 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.5)] bg-[rgba(6,20,34,0.92)] px-2.5 py-1 text-xs text-[var(--nova-text)]">
              {attachedFile.kind === "image" && attachedFile.previewUrl ? (
                <img
                  src={attachedFile.previewUrl}
                  alt={attachedFile.name}
                  className="h-6 w-6 rounded object-cover"
                />
              ) : (
                <AudioLines className="h-4 w-4 shrink-0 text-[var(--nova-accent)]" />
              )}
              <span className="max-w-[200px] truncate font-mono text-[11px]">
                {attachedFile.name}
              </span>
              <span className="font-mono text-[9px] tracking-wider text-[var(--nova-accent)]">
                {attachedFile.kind === "image" ? "OCR/EDIT" : "STT"}
              </span>
              <button
                type="button"
                onClick={clearAttachedFile}
                aria-label="Remove attached file"
                className="rounded p-0.5 text-[var(--nova-muted)] hover:bg-[rgba(var(--nova-accent-rgb),0.18)] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="mx-auto flex w-full max-w-4xl items-center gap-2 sm:gap-2.5">
          {/* ML / EN-IN (Fast Command Mode) / EN-US Language Toggle */}
          <div
            role="group"
            aria-label="Voice recognition language"
            className="flex h-12 shrink-0 items-center rounded-xl border border-[rgba(var(--nova-accent-rgb),0.35)] bg-[rgba(4,14,24,0.92)] p-1"
          >
            <button
              type="button"
              onClick={() => {
                setVoiceLang("ml-IN");
                pushActivity("VOICE", "MODE: MALAYALAM (ML-IN)");
              }}
              title="Malayalam (ml-IN)"
              className={`h-full whitespace-nowrap rounded-lg px-2 font-mono text-[11px] font-semibold tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)] ${
                voiceLang === "ml-IN"
                  ? "border border-[rgba(var(--nova-accent-rgb),0.55)] bg-[rgba(var(--nova-accent-rgb),0.2)] text-[var(--nova-text)]"
                  : "border border-transparent text-[var(--nova-muted)] hover:text-[var(--nova-text)]"
              }`}
            >
              ML
            </button>
            <button
              type="button"
              onClick={() => {
                setVoiceLang("en-IN");
                pushActivity("VOICE", "MODE: FAST COMMANDS (EN-IN)");
              }}
              title="Fast Command Mode (en-IN — English/Manglish)"
              className={`h-full whitespace-nowrap rounded-lg px-2 font-mono text-[11px] font-semibold tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)] ${
                voiceLang === "en-IN"
                  ? "border border-[rgba(var(--nova-accent-rgb),0.55)] bg-[rgba(var(--nova-accent-rgb),0.2)] text-[var(--nova-text)]"
                  : "border border-transparent text-[var(--nova-muted)] hover:text-[var(--nova-text)]"
              }`}
            >
              IN
            </button>
            <button
              type="button"
              onClick={() => {
                setVoiceLang("en-US");
                pushActivity("VOICE", "MODE: ENGLISH (EN-US)");
              }}
              title="English (en-US)"
              className={`h-full whitespace-nowrap rounded-lg px-2 font-mono text-[11px] font-semibold tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)] ${
                voiceLang === "en-US"
                  ? "border border-[rgba(var(--nova-accent-rgb),0.55)] bg-[rgba(var(--nova-accent-rgb),0.2)] text-[var(--nova-text)]"
                  : "border border-transparent text-[var(--nova-muted)] hover:text-[var(--nova-text)]"
              }`}
            >
              EN
            </button>
          </div>

          {/* Manual Pause / Resume Mic Button */}
          <button
            type="button"
            onClick={handleMicPauseToggle}
            title={
              !isSttSupported
                ? "Speech recognition unavailable in this browser"
                : handsFreeEnabled
                  ? "Pause continuous microphone"
                  : "Resume continuous microphone"
            }
            aria-label={handsFreeEnabled ? "Pause microphone" : "Resume microphone"}
            className={`flex h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-xs font-medium tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nova-accent)] ${
              handsFreeEnabled
                ? isListening
                  ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.24)] text-white"
                  : "border-[rgba(var(--nova-accent-rgb),0.5)] bg-[rgba(6,22,38,0.92)] text-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.16)]"
                : "border-[rgba(140,165,180,0.4)] bg-[rgba(7,19,32,0.88)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)] hover:text-[var(--nova-text)]"
            }`}
          >
            {handsFreeEnabled ? (
              <Mic className="h-4 w-4 shrink-0" />
            ) : (
              <MicOff className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {handsFreeEnabled ? "Pause Mic" : "Resume Mic"}
            </span>
          </button>

          {/* Live Voice Waveform Visualizer (WaveSurfer styling, paused automatically in Focus/Lite mode) */}
          <LiveWaveform
            state={novaState}
            micLevel={micLevel}
            speechLevel={speechLevel}
            accentRgb={accentRgb}
            paused={mediaFocusMode || perfMode === "2d"}
          />

          {/* Text Command Input Bar with Attach File (+) */}
          <form
            onSubmit={handleFormSubmit}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-[rgba(var(--nova-accent-rgb),0.36)] bg-[rgba(4,14,24,0.92)] px-2.5 py-1.5 transition-colors focus-within:border-[var(--nova-accent)]"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,audio/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={isThinking}
              onClick={() => fileInputRef.current?.click()}
              title="Attach image (OCR/Edit) or audio (STT)"
              aria-label="Attach image or audio file"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(var(--nova-accent-rgb),0.08)] text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.2)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                attachedFile
                  ? attachedFile.kind === "audio"
                    ? "Press Send to transcribe audio..."
                    : "Ask about this image (OCR, describe, edit)..."
                  : forcedTool
                    ? `Describe your ${forcedTool.toLowerCase().replace("_", " ")} request...`
                    : voiceLang === "ml-IN"
                      ? "പാട്ട് പ്ലേ ചെയ്യാനോ ചിത്രം ഉണ്ടാക്കാനോ ഇവിടെ ടൈപ്പ് ചെയ്യൂ..."
                      : "Ask, play a song, generate an image, or attach a file..."
              }
              aria-label="Command input"
              disabled={isThinking}
              className="w-full bg-transparent py-2 text-sm text-[var(--nova-text)] placeholder:text-[var(--nova-muted)]/70 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isThinking || (!inputText.trim() && !attachedFile)}
              aria-label="Send command"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[rgba(var(--nova-accent-rgb),0.45)] bg-[rgba(var(--nova-accent-rgb),0.14)] text-[var(--nova-accent)] transition-colors hover:bg-[rgba(var(--nova-accent-rgb),0.26)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {/* Conversation Log Toggle */}
          <button
            type="button"
            onClick={() => setLogOpen((prev) => !prev)}
            aria-label={logOpen ? "Hide conversation log" : "Show conversation log"}
            title="Conversation log"
            className={`hidden h-12 w-12 shrink-0 items-center justify-center rounded-full border transition-colors sm:flex ${
              logOpen
                ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.2)] text-[var(--nova-text)]"
                : "border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(4,14,24,0.88)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)]"
            }`}
          >
            <MessageSquare className="h-4 w-4" />
          </button>

          {/* Voice Mute / Unmute Toggle */}
          <button
            type="button"
            onClick={() => {
              setMuted((prev) => {
                pushActivity("AUDIO", prev ? "VOICE UNMUTED" : "VOICE MUTED");
                return !prev;
              });
            }}
            aria-label={muted ? "Unmute N.O.V.A. voice" : "Mute N.O.V.A. voice"}
            title={muted ? "Unmute voice" : "Mute voice"}
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border transition-colors ${
              muted
                ? "border-[rgba(140,165,180,0.4)] bg-[rgba(7,19,32,0.88)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)]"
                : "border-[rgba(var(--nova-accent-rgb),0.4)] bg-[rgba(4,14,24,0.88)] text-[var(--nova-accent)] hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)]"
            }`}
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>

        {/* Corner Watermark */}
        <div className="mt-2 flex items-center justify-between px-1">
          <p className="font-mono text-[10px] tracking-[0.2em] text-[var(--nova-muted)]/75">
            N.O.V.A. // BUILT FOR C.A. AKASH KUMAR
          </p>
          <p className="font-mono text-[10px] tracking-[0.14em] text-[var(--nova-muted)]">
            {effectiveRecognitionLang.toUpperCase()}
            {activeVideo && fastEnInDuringMusic && voiceLang !== "en-IN" ? " (auto)" : ""}
            {" · "}
            {mediaCommandMode
              ? "Command mode"
              : mediaFocusMode
                ? "Focus mode"
                : handsFreeEnabled
                  ? "Hands-free ON"
                  : "Mic paused"}
            {muted ? " · Muted" : ""}
          </p>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
}
