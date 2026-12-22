import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  X,
  Eye,
  EyeOff,
  Check,
  AlertTriangle,
  KeyRound,
  Trash2,
  Loader2,
  ArrowUp,
  ArrowDown,
  Youtube,
  ExternalLink,
} from "lucide-react";
import {
  getProviderCooldownRemaining,
  loadAiBrainHubSettings,
  resetAllCooldowns,
  saveAiBrainHubSettings,
  testFreeAiSearch,
  testProviderConnection,
  testYouTubeApiKey,
} from "../services/aiRouter";
import type {
  AiBrainHubSettings,
  ConnectionMode,
  ProviderId,
  ProviderTestResult,
  RoutingMode,
} from "../services/aiRouter";
import { runTestImage } from "../services/capabilityRouter";
import type { NovaArtifact, ResourceCard } from "../types/nova";

export const YOUTUBE_KEY_STORAGE_KEY = "nova_youtube_api_key";

export function getSavedYouTubeApiKey(): {
  key: string;
  source: "localStorage" | "env" | "none";
} {
  try {
    const localKey = window.localStorage.getItem(YOUTUBE_KEY_STORAGE_KEY)?.trim() || "";
    if (localKey) return { key: localKey, source: "localStorage" };
  } catch {
    // Ignore storage access errors
  }

  const envKey = (import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined)?.trim() || "";
  if (envKey) return { key: envKey, source: "env" };

  return { key: "", source: "none" };
}

export type SettingsTab = "youtube" | "brain";

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  promptReason?: string | null;
  sessionToken: string | null;
  onClose: () => void;
  onKeyChanged: (newKey: string) => void;
  onHubSettingsChanged: (next: AiBrainHubSettings) => void;
  onLog?: (tag: string, message: string) => void;
  onSearchCardsPreview?: (cards: ResourceCard[], query: string) => void;
  onArtifactPreview?: (artifact: NovaArtifact) => void;
}

const PROVIDER_CAPABILITY_BADGES: Record<ProviderId, string[]> = {
  gemini: ["CHAT", "SEARCH", "OCR"],
  groq: ["CHAT", "AUDIO", "STT"],
  openrouter: ["CHAT", "IMAGE", "AUDIO"],
  nvidia: ["CHAT", "IMAGE"],
  cohere: ["CHAT"],
  sambanova: ["CHAT"],
  cloudflare: ["CHAT", "IMAGE"],
  freeai: ["CHAT", "SEARCH", "IMAGE", "AUDIO", "STT", "OCR"],
};

const FIXED_DISPLAY_ORDER: ProviderId[] = [
  "gemini",
  "groq",
  "openrouter",
  "nvidia",
  "cohere",
  "sambanova",
  "cloudflare",
  "freeai",
];

function hasSavedKey(id: ProviderId, savedHub: AiBrainHubSettings): boolean {
  const cfg = savedHub.providers[id];
  if (!cfg) return false;
  if (id === "cloudflare") {
    return Boolean(cfg.apiKey.trim() && cfg.accountId?.trim());
  }
  return Boolean(cfg.apiKey.trim());
}

export function SettingsModal({
  isOpen,
  promptReason,
  sessionToken,
  onClose,
  onKeyChanged,
  onHubSettingsChanged,
  onLog,
  onSearchCardsPreview,
  onArtifactPreview,
}: SettingsModalProps) {
  // YouTube Data API v3 state
  const [ytInput, setYtInput] = useState("");
  const [ytSavedInfo, setYtSavedInfo] = useState<{
    key: string;
    source: "localStorage" | "env" | "none";
  }>({ key: "", source: "none" });

  // All 7 AI provider configs (saved in localStorage under nova_provider_config)
  const [hub, setHub] = useState<AiBrainHubSettings>(() => loadAiBrainHubSettings());
  const [savedHub, setSavedHub] = useState<AiBrainHubSettings>(() => loadAiBrainHubSettings());

  // Per-card UI state
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, ProviderTestResult>>({});
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const ytInfo = getSavedYouTubeApiKey();
    setYtSavedInfo(ytInfo);
    setYtInput(ytInfo.source === "localStorage" ? ytInfo.key : "");
    const loadedHub = loadAiBrainHubSettings();
    setHub(loadedHub);
    setSavedHub(loadedHub);
    setRevealed({});
    setSavedBanner(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isYtSaved = ytSavedInfo.key.trim().length > 0;
  const savedCount =
    (isYtSaved ? 1 : 0) +
    FIXED_DISPLAY_ORDER.filter((id) => hasSavedKey(id, savedHub)).length;

  function updateProvider(
    id: ProviderId,
    patch: Partial<AiBrainHubSettings["providers"][ProviderId]>
  ) {
    setHub((prev) => ({
      ...prev,
      providers: {
        ...prev.providers,
        [id]: { ...prev.providers[id], ...patch },
      },
    }));
    if (savedBanner) setSavedBanner(false);
  }

  function movePriority(index: number, delta: -1 | 1) {
    setHub((prev) => {
      const nextOrder = [...prev.priorityOrder];
      const target = index + delta;
      if (target < 0 || target >= nextOrder.length) return prev;
      [nextOrder[index], nextOrder[target]] = [nextOrder[target], nextOrder[index]];
      return { ...prev, priorityOrder: nextOrder };
    });
    if (savedBanner) setSavedBanner(false);
  }

  async function handleTestYoutube() {
    const keyToTest = ytInput.trim() || ytSavedInfo.key.trim();
    setTesting((prev) => ({ ...prev, youtube: true }));
    const res = await testYouTubeApiKey(keyToTest);
    setTestResults((prev) => ({ ...prev, youtube: res }));
    setTesting((prev) => ({ ...prev, youtube: false }));
  }

  async function handleTestProvider(id: ProviderId) {
    const cfg = hub.providers[id];
    setTesting((prev) => ({ ...prev, [id]: true }));
    const res = await testProviderConnection(cfg, hub.connectionMode, sessionToken, onLog);
    setTestResults((prev) => ({ ...prev, [id]: res }));
    setTesting((prev) => ({ ...prev, [id]: false }));
  }

  async function handleTestFreeAiSearch() {
    const cfg = hub.providers.freeai;
    setTesting((prev) => ({ ...prev, freeai_search: true }));
    const res = await testFreeAiSearch(cfg, hub.connectionMode, onLog);
    setTestResults((prev) => ({ ...prev, freeai: res }));
    setTesting((prev) => ({ ...prev, freeai_search: false }));
    if (res.ok && res.cards && res.cards.length > 0) {
      onSearchCardsPreview?.(res.cards, "latest AI news");
    }
  }

  async function handleTestImage(id: "freeai" | "cloudflare") {
    const cfg = hub.providers[id];
    const key = `${id}_image`;
    setTesting((prev) => ({ ...prev, [key]: true }));
    const art = await runTestImage(cfg, hub.connectionMode, onLog);
    setTesting((prev) => ({ ...prev, [key]: false }));
    setTestResults((prev) => ({
      ...prev,
      [id]: {
        ok: art.type === "image",
        badge: art.type === "image" ? `IMAGE OK · ${art.model}` : "Image Failed",
        detail:
          art.type === "image"
            ? "Opened in Output Studio"
            : art.errorDetails?.[0] || art.text,
        latencyMs: 0,
      },
    }));
    onArtifactPreview?.(art);
  }

  function handleClearYoutube() {
    try {
      window.localStorage.removeItem(YOUTUBE_KEY_STORAGE_KEY);
    } catch {
      // Ignore
    }
    const nextInfo = getSavedYouTubeApiKey();
    setYtSavedInfo(nextInfo);
    setYtInput("");
    setTestResults((prev) => {
      const copy = { ...prev };
      delete copy.youtube;
      return copy;
    });
    onKeyChanged(nextInfo.key);
  }

  function handleSaveAllKeys() {
    // 1. Save (or preserve env) YouTube key
    const trimmedYt = ytInput.trim();
    try {
      if (trimmedYt) {
        window.localStorage.setItem(YOUTUBE_KEY_STORAGE_KEY, trimmedYt);
        setYtSavedInfo({ key: trimmedYt, source: "localStorage" });
        onKeyChanged(trimmedYt);
      } else if (ytSavedInfo.source === "localStorage") {
        window.localStorage.removeItem(YOUTUBE_KEY_STORAGE_KEY);
        const fallback = getSavedYouTubeApiKey();
        setYtSavedInfo(fallback);
        onKeyChanged(fallback.key);
      }
    } catch {
      // Ignore storage quota errors
    }

    // 2. Normalize & save all 7 AI providers under localStorage["nova_provider_config"]
    const normalizedProviders = { ...hub.providers };
    for (const id of FIXED_DISPLAY_ORDER) {
      const cur = hub.providers[id];
      normalizedProviders[id] = {
        ...cur,
        apiKey: cur.apiKey.trim(),
        accountId: id === "cloudflare" ? (cur.accountId || "").trim() : cur.accountId,
        model: cur.model.trim() || cur.presets[0] || cur.model,
      };
    }

    const normalizedHub: AiBrainHubSettings = {
      ...hub,
      providers: normalizedProviders,
    };

    saveAiBrainHubSettings(normalizedHub);
    resetAllCooldowns();
    setHub(normalizedHub);
    setSavedHub(normalizedHub);
    onHubSettingsChanged(normalizedHub);
    setSavedBanner(true);
  }

  const orderedIds = FIXED_DISPLAY_ORDER;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="N.O.V.A. API Keys & Settings"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02060c]/86 px-3 py-4 backdrop-blur-sm sm:px-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="nova-glass relative flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Corner precision ticks */}
        <div className="pointer-events-none absolute -left-px -top-px h-4 w-4 border-l-2 border-t-2 border-[var(--nova-accent)]" />
        <div className="pointer-events-none absolute -right-px -top-px h-4 w-4 border-r-2 border-t-2 border-[var(--nova-accent)]" />
        <div className="pointer-events-none absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-[var(--nova-accent)]" />
        <div className="pointer-events-none absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-[var(--nova-accent)]" />

        {/* Sticky Modal Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[rgba(var(--nova-accent-rgb),0.2)] px-5 pb-3.5 pt-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-[var(--nova-accent)]" />
            <div>
              <h2
                className="text-lg font-semibold tracking-wider text-[var(--nova-text)]"
                style={{ fontFamily: "var(--font-display)" }}
              >
                API Keys &amp; AI Brain Hub
              </h2>
              <p className="text-xs text-[var(--nova-muted)]">
                All {FIXED_DISPLAY_ORDER.length + 1} keys visible below · Stored locally in this browser ({savedCount} saved).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close API Keys settings"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(var(--nova-accent-rgb),0.05)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body — ALL Provider Cards Stacked Directly (No Tabs) */}
        <div className="nova-scroll flex-1 space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
          {promptReason && !isYtSaved && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-400/45 bg-amber-950/40 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>{promptReason}</span>
            </div>
          )}

          {/* Routing & Connection Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[rgba(var(--nova-accent-rgb),0.22)] bg-[rgba(3,9,17,0.72)] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-mono text-[10px] tracking-[0.12em] text-[var(--nova-muted)]">
                ROUTING:
              </span>
              {(
                [
                  ["auto", "Auto (Smart)"],
                  ["priority", "Priority Chain"],
                  ["pin", "Pin Single"],
                ] as Array<[RoutingMode, string]>
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setHub((prev) => ({ ...prev, routingMode: val }))}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    hub.routingMode === val
                      ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.22)] text-[var(--nova-text)]"
                      : "border-[rgba(var(--nova-accent-rgb),0.2)] text-[var(--nova-muted)] hover:text-[var(--nova-text)]"
                  }`}
                >
                  {label}
                </button>
              ))}

              {hub.routingMode === "pin" && (
                <select
                  value={hub.pinnedProvider}
                  onChange={(e) =>
                    setHub((prev) => ({
                      ...prev,
                      pinnedProvider: e.target.value as ProviderId,
                    }))
                  }
                  aria-label="Pinned AI provider"
                  className="rounded-md border border-[rgba(var(--nova-accent-rgb),0.36)] bg-[#040d18] px-2 py-1 text-[11px] text-[var(--nova-text)] focus:border-[var(--nova-accent)] focus:outline-none"
                >
                  {orderedIds.map((id) => (
                    <option key={id} value={id}>
                      {hub.providers[id].label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[var(--nova-muted)]">
                MODE:
              </span>
              {(
                [
                  ["direct", "Direct Browser"],
                  ["proxy", "Netlify Proxy"],
                ] as Array<[ConnectionMode, string]>
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setHub((prev) => ({ ...prev, connectionMode: val }))}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    hub.connectionMode === val
                      ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.22)] text-[var(--nova-text)]"
                      : "border-[rgba(var(--nova-accent-rgb),0.2)] text-[var(--nova-muted)] hover:text-[var(--nova-text)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* ── 1. YouTube Data API v3 Card ── */}
          <div className="rounded-xl border border-[rgba(var(--nova-accent-rgb),0.34)] bg-[var(--nova-surface)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  aria-label={isYtSaved ? "Key saved" : "No saved key"}
                  title={isYtSaved ? "Saved" : "Not configured"}
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    isYtSaved
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                      : "bg-slate-600"
                  }`}
                />
                <Youtube className="h-4 w-4 text-[var(--nova-accent)]" />
                <h3 className="text-sm font-semibold text-[var(--nova-text)]">
                  YouTube Data API v3
                </h3>
                <span className="font-mono text-[10px] text-[var(--nova-muted)]">
                  {YOUTUBE_KEY_STORAGE_KEY}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {ytSavedInfo.source === "localStorage" && (
                  <button
                    type="button"
                    onClick={handleClearYoutube}
                    className="flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-950/25 px-2 py-1 text-[10px] font-medium text-rose-200 hover:border-rose-400 hover:bg-rose-900/40"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                )}
                <a
                  href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-[10px] text-[var(--nova-muted)] hover:text-[var(--nova-accent)]"
                >
                  <span>Get Key</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <input
                  type={revealed.youtube ? "text" : "password"}
                  value={ytInput}
                  onChange={(e) => {
                    setYtInput(e.target.value);
                    if (savedBanner) setSavedBanner(false);
                  }}
                  placeholder={
                    ytSavedInfo.source === "env"
                      ? "Using VITE_YOUTUBE_API_KEY env (paste to override)"
                      : "Paste YouTube Data API v3 Key"
                  }
                  aria-label="YouTube Data API v3 Key"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-lg border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[#030a13]/95 py-2 pl-3 pr-9 font-mono text-[11px] text-[var(--nova-text)] placeholder:font-sans placeholder:text-[var(--nova-muted)]/60 focus:border-[var(--nova-accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setRevealed((prev) => ({ ...prev, youtube: !prev.youtube }))
                  }
                  aria-label={revealed.youtube ? "Hide YouTube key" : "Show YouTube key"}
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-[var(--nova-muted)] hover:text-[var(--nova-accent)]"
                >
                  {revealed.youtube ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <button
                type="button"
                disabled={Boolean(testing.youtube)}
                onClick={handleTestYoutube}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.42)] bg-[rgba(var(--nova-accent-rgb),0.12)] px-3 py-2 font-mono text-[10px] font-semibold text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.24)] disabled:opacity-50"
              >
                {testing.youtube && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>Test</span>
              </button>
            </div>

            {testResults.youtube && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                <span
                  className={
                    testResults.youtube.ok ? "text-emerald-300" : "text-rose-300"
                  }
                >
                  {testResults.youtube.badge}
                </span>
                {testResults.youtube.detail && (
                  <span className="truncate text-[var(--nova-muted)]">
                    {testResults.youtube.detail}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* ── 2–8. All 7 AI Brain Provider Cards ── */}
          {orderedIds.map((id) => {
            const cfg = hub.providers[id];
            const isRevealed = Boolean(revealed[id]);
            const isTesting = Boolean(testing[id]);
            const result = testResults[id];
            const cooldownSec = getProviderCooldownRemaining(id);
            const keySaved = hasSavedKey(id, savedHub);
            const priorityIdx = hub.priorityOrder.indexOf(id);
            const cfBasePreview =
              id === "cloudflare"
                ? `https://api.cloudflare.com/client/v4/accounts/${
                    (cfg.accountId || "").trim() || "${accountId}"
                  }/ai/v1`
                : cfg.baseUrl;

            return (
              <div
                key={id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  cfg.enabled
                    ? "border-[rgba(var(--nova-accent-rgb),0.3)] bg-[var(--nova-surface)]"
                    : "border-[rgba(140,160,175,0.2)] bg-[#040a12]/65 opacity-75"
                }`}
              >
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      aria-label={keySaved ? "Key saved" : "No saved key"}
                      title={keySaved ? "Key saved locally" : "No saved key"}
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        keySaved
                          ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                          : "bg-slate-600"
                      }`}
                    />
                    <h3 className="text-sm font-semibold text-[var(--nova-text)]">
                      {cfg.label}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1">
                      {PROVIDER_CAPABILITY_BADGES[id].map((badge) => (
                        <span
                          key={badge}
                          className="rounded border border-[rgba(var(--nova-accent-rgb),0.26)] bg-[rgba(var(--nova-accent-rgb),0.08)] px-1.5 py-0.5 font-mono text-[8px] font-semibold tracking-wider text-[var(--nova-accent)]"
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                    {id === "gemini" && !keySaved && (
                      <span className="rounded border border-[rgba(var(--nova-accent-rgb),0.28)] bg-[rgba(var(--nova-accent-rgb),0.08)] px-1.5 py-0.5 font-mono text-[9px] text-[var(--nova-accent)]">
                        ENV DEFAULT
                      </span>
                    )}
                    {cooldownSec > 0 && (
                      <span className="font-mono text-[10px] text-[var(--nova-amber)]">
                        COOLDOWN {cooldownSec}s
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {hub.routingMode === "priority" && priorityIdx !== -1 && (
                      <>
                        <span className="font-mono text-[10px] text-[var(--nova-muted)]">
                          #{priorityIdx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => movePriority(priorityIdx, -1)}
                          disabled={priorityIdx === 0}
                          aria-label={`Move ${cfg.label} up`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[rgba(var(--nova-accent-rgb),0.24)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePriority(priorityIdx, 1)}
                          disabled={priorityIdx === hub.priorityOrder.length - 1}
                          aria-label={`Move ${cfg.label} down`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[rgba(var(--nova-accent-rgb),0.24)] text-[var(--nova-muted)] hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </>
                    )}
                    <label className="ml-1 flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--nova-text)]">
                      <input
                        type="checkbox"
                        checked={cfg.enabled}
                        onChange={(e) =>
                          updateProvider(id, { enabled: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-[var(--nova-accent)]"
                      />
                      <span>Enable</span>
                    </label>
                  </div>
                </div>

                {/* Base URL line */}
                {id !== "gemini" ? (
                  <p className="mt-1 truncate font-mono text-[10px] text-[var(--nova-muted)]">
                    {cfBasePreview}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[var(--nova-muted)]">
                    Optional key override — uses existing AI Studio server env key if left blank.
                  </p>
                )}

                {/* Credential Inputs */}
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  {id === "cloudflare" && (
                    <input
                      type="text"
                      value={cfg.accountId || ""}
                      onChange={(e) =>
                        updateProvider(id, { accountId: e.target.value })
                      }
                      placeholder="Account ID (required)"
                      aria-label="Cloudflare Account ID"
                      autoComplete="off"
                      spellCheck={false}
                      className="rounded-lg border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[#030a13]/95 px-3 py-2 font-mono text-[11px] text-[var(--nova-text)] placeholder:font-sans placeholder:text-[var(--nova-muted)]/60 focus:border-[var(--nova-accent)] focus:outline-none"
                    />
                  )}

                  <div className={`relative ${id === "cloudflare" ? "" : "sm:col-span-2"}`}>
                    <input
                      type={isRevealed ? "text" : "password"}
                      value={cfg.apiKey}
                      onChange={(e) => updateProvider(id, { apiKey: e.target.value })}
                      placeholder={
                        id === "gemini"
                          ? "Optional Google Gemini API Key"
                          : id === "cloudflare"
                            ? "API Token (required)"
                            : id === "freeai"
                              ? "sk-free-..."
                              : `Paste ${cfg.label} API Key`
                      }
                      aria-label={`${cfg.label} API key`}
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-lg border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[#030a13]/95 py-2 pl-3 pr-9 font-mono text-[11px] text-[var(--nova-text)] placeholder:font-sans placeholder:text-[var(--nova-muted)]/60 focus:border-[var(--nova-accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRevealed((prev) => ({ ...prev, [id]: !prev[id] }))
                      }
                      aria-label={isRevealed ? "Hide key" : "Show key"}
                      className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-[var(--nova-muted)] hover:text-[var(--nova-accent)]"
                    >
                      {isRevealed ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Editable Model ID + Test Button(s) */}
                <div className="mt-2 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={cfg.model}
                      onChange={(e) => updateProvider(id, { model: e.target.value })}
                      aria-label={`${cfg.label} Model ID`}
                      placeholder="Model ID"
                      spellCheck={false}
                      className="min-w-[180px] flex-1 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.24)] bg-[#030a13]/95 px-3 py-1.5 font-mono text-[11px] text-[var(--nova-text)] focus:border-[var(--nova-accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => handleTestProvider(id)}
                      className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.42)] bg-[rgba(var(--nova-accent-rgb),0.12)] px-3 py-1.5 font-mono text-[10px] font-semibold text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.24)] disabled:opacity-50"
                    >
                      {isTesting && <Loader2 className="h-3 w-3 animate-spin" />}
                      <span>{id === "freeai" ? "Test Chat" : "Test"}</span>
                    </button>
                    {id === "freeai" && (
                      <button
                        type="button"
                        disabled={Boolean(testing.freeai_search)}
                        onClick={handleTestFreeAiSearch}
                        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.42)] bg-[rgba(var(--nova-accent-rgb),0.12)] px-3 py-1.5 font-mono text-[10px] font-semibold text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.24)] disabled:opacity-50"
                      >
                        {testing.freeai_search && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        <span>Test Search</span>
                      </button>
                    )}
                    {(id === "freeai" || id === "cloudflare") && (
                      <button
                        type="button"
                        disabled={Boolean(testing[`${id}_image`])}
                        onClick={() => handleTestImage(id)}
                        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[rgba(var(--nova-accent-rgb),0.42)] bg-[rgba(var(--nova-accent-rgb),0.12)] px-3 py-1.5 font-mono text-[10px] font-semibold text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.24)] disabled:opacity-50"
                      >
                        {testing[`${id}_image`] && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        <span>Test Image</span>
                      </button>
                    )}
                  </div>

                  {/* Editable Image Model ID for image-capable providers */}
                  {(id === "freeai" ||
                    id === "cloudflare" ||
                    id === "nvidia" ||
                    id === "openrouter") && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="font-mono text-[9px] uppercase tracking-wider text-[var(--nova-muted)]">
                        Image Model:
                      </span>
                      <input
                        type="text"
                        value={cfg.imageModel || ""}
                        onChange={(e) =>
                          updateProvider(id, { imageModel: e.target.value })
                        }
                        placeholder={
                          id === "freeai"
                            ? "sdxl"
                            : id === "cloudflare"
                              ? "@cf/black-forest-labs/flux-1-schnell"
                              : "Optional image model ID"
                        }
                        spellCheck={false}
                        className="min-w-[160px] flex-1 rounded-md border border-[rgba(var(--nova-accent-rgb),0.2)] bg-[#030a13]/95 px-2.5 py-1 font-mono text-[10px] text-[var(--nova-text)] focus:border-[var(--nova-accent)] focus:outline-none"
                      />
                      {cfg.imagePresets && (
                        <div className="flex flex-wrap items-center gap-1">
                          {cfg.imagePresets.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => updateProvider(id, { imageModel: preset })}
                              className={`rounded border px-1.5 py-0.5 font-mono text-[9px] ${
                                cfg.imageModel === preset
                                  ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.18)] text-[var(--nova-text)]"
                                  : "border-[rgba(var(--nova-accent-rgb),0.16)] text-[var(--nova-muted)] hover:text-[var(--nova-text)]"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {id === "freeai" && (
                    <p className="text-[10px] text-[var(--nova-muted)]">
                      All <code className="text-[var(--nova-accent)]">auto*</code> IDs use Free.ai&apos;s self-hosted free pool only.
                    </p>
                  )}

                  {/* Quick Model Presets */}
                  <div className="flex flex-wrap items-center gap-1">
                    {cfg.presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateProvider(id, { model: preset })}
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                          cfg.model === preset
                            ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.18)] text-[var(--nova-text)]"
                            : "border-[rgba(var(--nova-accent-rgb),0.16)] text-[var(--nova-muted)] hover:border-[rgba(var(--nova-accent-rgb),0.45)] hover:text-[var(--nova-text)]"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  {/* Inline Test Result */}
                  {result && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono text-[10px]">
                      <span
                        className={
                          result.ok ? "text-emerald-300" : "text-rose-300"
                        }
                      >
                        {result.badge}
                      </span>
                      {result.detail && (
                        <span className="truncate text-[var(--nova-muted)]">
                          {result.detail}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Sticky Footer — Prominent SAVE ALL KEYS Button */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[rgba(var(--nova-accent-rgb),0.22)] bg-[rgba(3,9,17,0.92)] px-5 py-3.5 sm:px-6">
          <div className="min-w-0 text-xs">
            {savedBanner ? (
              <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <Check className="h-4 w-4" />
                Saved ✓ (cooldowns reset)
              </span>
            ) : (
              <span className="text-[11px] text-[var(--nova-muted)]">
                Keys save locally to <code className="text-[var(--nova-accent)]">nova_provider_config</code>.
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveAllKeys}
            className="flex shrink-0 items-center gap-2 rounded-lg border border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.24)] px-6 py-2.5 text-xs font-semibold tracking-[0.14em] text-white shadow-[0_0_16px_rgba(var(--nova-accent-rgb),0.32)] transition-colors hover:bg-[rgba(var(--nova-accent-rgb),0.36)]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {savedBanner ? (
              <>
                <Check className="h-4 w-4 text-emerald-300" />
                <span>Saved ✓</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4 text-[var(--nova-accent)]" />
                <span>SAVE ALL KEYS</span>
              </>
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
