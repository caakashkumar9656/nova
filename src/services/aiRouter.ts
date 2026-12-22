import { parseAiActionTag } from "../utils/commandRouter";
import type { NovaAppAction } from "../utils/commandRouter";
import type { ChatApiResponse, ResourceCard, VoiceLang } from "../types/nova";

export type ProviderId =
  | "gemini"
  | "groq"
  | "openrouter"
  | "nvidia"
  | "cohere"
  | "sambanova"
  | "cloudflare"
  | "freeai";

export type RoutingMode = "auto" | "priority" | "pin";
export type AutoProfile = "auto" | "fast" | "deep" | "malayalam";
export type ConnectionMode = "direct" | "proxy";

export interface ProviderConfig {
  id: ProviderId;
  label: string;
  shortLabel: string;
  baseUrl: string;
  apiKey: string;
  accountId?: string; // Cloudflare Workers AI only
  model: string;
  presets: string[];
  imageModel?: string;
  imagePresets?: string[];
  paidImageEnabled?: boolean; // Opt-in only (e.g., Gemini paid tier)
  enabled: boolean;
  note: string;
  isOpenAICompatible: boolean;
}

export interface AiBrainHubSettings {
  routingMode: RoutingMode;
  autoProfile: AutoProfile;
  pinnedProvider: ProviderId;
  connectionMode: ConnectionMode;
  priorityOrder: ProviderId[];
  providers: Record<ProviderId, ProviderConfig>;
}

export interface ActiveBrainTelemetry {
  providerId: ProviderId;
  label: string;
  model: string;
  latencyMs: number;
  isFallback: boolean;
  taskKind: "search" | "fast" | "deep" | "malayalam" | "priority" | "pin";
}

export interface ProviderTestResult {
  ok: boolean;
  badge: string;
  detail?: string;
  latencyMs: number;
  cards?: ResourceCard[];
}

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface RouteChatParams {
  message: string;
  lang: VoiceLang;
  history: ChatTurn[];
  sessionToken: string;
  onLog?: (tag: string, message: string) => void;
}

export interface RouteChatOutput {
  reply: string;
  action: NovaAppAction | null;
  cards: ResourceCard[];
  searchQueries: string[];
  openPanel: boolean;
  playIntent?: boolean;
  youtubeQuery?: string;
  notice?: string;
  telemetry: ActiveBrainTelemetry;
}

export const AI_HUB_STORAGE_KEY = "nova_provider_config";
const LEGACY_AI_HUB_STORAGE_KEY = "nova_ai_brain_hub_v1";

const DEFAULT_ORDER: ProviderId[] = [
  "gemini",
  "groq",
  "openrouter",
  "nvidia",
  "cohere",
  "sambanova",
  "cloudflare",
  "freeai",
];

export function createDefaultHubSettings(): AiBrainHubSettings {
  return {
    routingMode: "auto",
    autoProfile: "auto",
    pinnedProvider: "gemini",
    connectionMode: "direct",
    priorityOrder: [...DEFAULT_ORDER],
    providers: {
      gemini: {
        id: "gemini",
        label: "Google Gemini",
        shortLabel: "GEMINI",
        baseUrl: "",
        apiKey: "",
        model: "gemini-3.5-flash-lite",
        presets: ["gemini-3.5-flash-lite", "gemini-helium"],
        enabled: true,
        note: "Optional key if AI Studio server env is already configured. Best for Malayalam & Search.",
        isOpenAICompatible: false,
      },
      groq: {
        id: "groq",
        label: "GroqCloud",
        shortLabel: "GROQ",
        baseUrl: "https://api.groq.com/openai/v1",
        apiKey: "",
        model: "openai/gpt-oss-120b",
        presets: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
        enabled: true,
        note: "Ultra-fast everyday chat & short responses.",
        isOpenAICompatible: true,
      },
      openrouter: {
        id: "openrouter",
        label: "OpenRouter",
        shortLabel: "OPENROUTER",
        baseUrl: "https://openrouter.ai/api/v1",
        apiKey: "",
        model: "openrouter/free",
        presets: [
          "openrouter/free",
          "google/gemma-4-31b-it:free",
          "z-ai/glm-5.3:free",
          "nvidia/nemotron-3-ultra-550b-a55b:free",
          "nvidia/nemotron-3.5-super-vl:free",
        ],
        enabled: true,
        note: "Multi-model hub with free reasoning & Gemma Malayalam presets.",
        isOpenAICompatible: true,
      },
      nvidia: {
        id: "nvidia",
        label: "NVIDIA NIM",
        shortLabel: "NVIDIA",
        baseUrl: "https://integrate.api.nvidia.com/v1",
        apiKey: "",
        model: "nvidia/nemotron-3-ultra-550b-a55b",
        presets: [
          "nvidia/nemotron-3-ultra-550b-a55b",
          "nvidia/nemotron-3.5-super-vl-120b-a12b",
        ],
        enabled: true,
        note: "High-capacity reasoning & coding models.",
        isOpenAICompatible: true,
      },
      cohere: {
        id: "cohere",
        label: "Cohere",
        shortLabel: "COHERE",
        baseUrl: "https://api.cohere.ai/compatibility/v1",
        apiKey: "",
        model: "command-a-03-2025",
        presets: [
          "command-a-03-2025",
          "command-a-plus-05-2026",
          "command-a-reasoning-08-2025",
        ],
        enabled: true,
        note: "Strong enterprise & multilingual reasoning.",
        isOpenAICompatible: true,
      },
      sambanova: {
        id: "sambanova",
        label: "SambaNova Cloud",
        shortLabel: "SAMBANOVA",
        baseUrl: "https://api.sambanova.ai/v1",
        apiKey: "",
        model: "gpt-oss-120b",
        presets: ["gpt-oss-120b", "gemma-4-31B-it", "Meta-Llama-3.3-70B-Instruct"],
        enabled: true,
        note: "Fast cloud inference with Llama 3.3 & Gemma.",
        isOpenAICompatible: true,
      },
      cloudflare: {
        id: "cloudflare",
        label: "Cloudflare Workers AI",
        shortLabel: "CF-AI",
        baseUrl: "https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1",
        apiKey: "",
        accountId: "",
        model: "@cf/zai-org/glm-4.7-flash",
        presets: [
          "@cf/zai-org/glm-4.7-flash",
          "@cf/google/gemma-4-26b-a4b-it",
          "@cf/meta/llama-3.1-8b-instruct",
        ],
        imageModel: "@cf/black-forest-labs/flux-1-schnell",
        imagePresets: [
          "@cf/black-forest-labs/flux-1-schnell",
          "@cf/black-forest-labs/flux-2-klein-4b",
        ],
        enabled: true,
        note: "Requires both Account ID and API Token.",
        isOpenAICompatible: true,
      },
      freeai: {
        id: "freeai",
        label: "Free.ai",
        shortLabel: "FREE.AI",
        baseUrl: "https://api.free.ai/v1",
        apiKey: "",
        model: "auto",
        presets: ["auto", "auto-fast", "auto-coding", "auto-reasoning"],
        imageModel: "sdxl",
        imagePresets: ["sdxl", "flux"],
        enabled: true,
        note: "All auto* IDs use Free.ai's self-hosted free pool only.",
        isOpenAICompatible: true,
      },
    },
  };
}

export function loadAiBrainHubSettings(): AiBrainHubSettings {
  const defaults = createDefaultHubSettings();
  if (typeof window === "undefined") return defaults;
  try {
    const raw =
      window.localStorage.getItem(AI_HUB_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_AI_HUB_STORAGE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<AiBrainHubSettings>;

    const mergedProviders = { ...defaults.providers };
    if (saved.providers && typeof saved.providers === "object") {
      for (const id of DEFAULT_ORDER) {
        const incoming = saved.providers[id];
        if (!incoming) continue;
        mergedProviders[id] = {
          ...defaults.providers[id],
          apiKey: typeof incoming.apiKey === "string" ? incoming.apiKey.trim() : "",
          accountId:
            id === "cloudflare" && typeof incoming.accountId === "string"
              ? incoming.accountId.trim()
              : defaults.providers[id].accountId,
          model:
            typeof incoming.model === "string" && incoming.model.trim()
              ? incoming.model.trim()
              : defaults.providers[id].model,
          imageModel:
            typeof incoming.imageModel === "string" && incoming.imageModel.trim()
              ? incoming.imageModel.trim()
              : defaults.providers[id].imageModel,
          paidImageEnabled:
            typeof incoming.paidImageEnabled === "boolean"
              ? incoming.paidImageEnabled
              : defaults.providers[id].paidImageEnabled,
          enabled:
            typeof incoming.enabled === "boolean"
              ? incoming.enabled
              : defaults.providers[id].enabled,
        };
      }
    }

    const order = Array.isArray(saved.priorityOrder)
      ? saved.priorityOrder.filter((id): id is ProviderId => DEFAULT_ORDER.includes(id))
      : [];
    for (const id of DEFAULT_ORDER) {
      if (!order.includes(id)) order.push(id);
    }

    const routingMode: RoutingMode =
      saved.routingMode === "priority" || saved.routingMode === "pin"
        ? saved.routingMode
        : "auto";

    const autoProfile: AutoProfile =
      saved.autoProfile === "fast" ||
      saved.autoProfile === "deep" ||
      saved.autoProfile === "malayalam"
        ? saved.autoProfile
        : "auto";

    const connectionMode: ConnectionMode =
      saved.connectionMode === "proxy" ? "proxy" : "direct";

    const pinnedProvider: ProviderId =
      saved.pinnedProvider && DEFAULT_ORDER.includes(saved.pinnedProvider)
        ? saved.pinnedProvider
        : "gemini";

    return {
      routingMode,
      autoProfile,
      pinnedProvider,
      connectionMode,
      priorityOrder: order,
      providers: mergedProviders,
    };
  } catch {
    return defaults;
  }
}

export function saveAiBrainHubSettings(settings: AiBrainHubSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AI_HUB_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

// ── Per-provider runtime cooldowns (cleared on Save & Reset Cooldowns) ───────

const providerCooldowns = new Map<ProviderId, { until: number; reason: string }>();

export function resetAllCooldowns(): void {
  providerCooldowns.clear();
}

export function getProviderCooldownRemaining(id: ProviderId): number {
  const entry = providerCooldowns.get(id);
  if (!entry) return 0;
  const remaining = Math.ceil((entry.until - Date.now()) / 1000);
  if (remaining <= 0) {
    providerCooldowns.delete(id);
    return 0;
  }
  return remaining;
}

function setCooldown(id: ProviderId, durationMs: number, reason: string): void {
  providerCooldowns.set(id, { until: Date.now() + durationMs, reason });
}

// ── Intent Classification for Smart Auto-Routing ──────────────────────────────

function isPlayMediaPrompt(prompt: string): boolean {
  if (
    /(പ്ലേ ചെയ്യ|പ്ലേ ചെയ്യൂ|പ്ലേ|കേൾപ്പിക്കൂ|കേൾക്കണം|പാട്ട്|പാട്ടുകൾ|ഗാനം|ഗാനങ്ങൾ|സോംഗ്|മ്യൂസിക്|വീഡിയോ പ്ലേ|വീഡിയോ കാണിക്കൂ)/.test(
      prompt
    )
  ) {
    return true;
  }
  return /\b(play|stream|put on|listen to|play cheyyu|play cheyyoo|play chey|pattu|paattu|pattukal|ganam|kelkkanam|kelppikku|song|music)\b/i.test(
    prompt
  );
}

function isSearchPrompt(prompt: string): boolean {
  if (
    /(ന്യൂസ്|വാർത്ത|വാർത്തകൾ|ആർട്ടിക്കിൾ|ലേഖനം|ലേഖനങ്ങൾ|വീഡിയോ|യൂട്യൂബ്|തപ്പുക|തിരയുക|വിവരങ്ങൾ|ഇന്നത്തെ|ലേറ്റസ്റ്റ്|കാലാവസ്ഥ|വില|മാർക്കറ്റ്|ഓഹരി)/.test(
      prompt
    )
  ) {
    return true;
  }
  return /\b(news|article|articles|headline|headlines|latest|today|todays|today's|recent|search|find|lookup|look up|youtube|video|videos|research|paper|study|report|updates|price|stock|market|weather|score|vartha|varthakal)\b/i.test(
    prompt
  );
}

export function isMalayalamPrompt(prompt: string): boolean {
  if (/[\u0D00-\u0D7F]/.test(prompt)) return true;
  return /\b(sugamano|sukhamano|enthanu|entha|enthokke|evide|eppol|engane|aaru|aaranu|njan|enikku|ente|ningal|parayu|parayoo|cheyyu|cheyyoo|venam|venda|illa|und|undo|aanu|aano|mathi|sheriyan|sheri|namaskaram|suprabhatham|vartha|varthakal|innu|innathe|puthiya|kerala|malayalam|sahayikku|ariyumo|valare|nalla|nandi)\b/i.test(
    prompt
  );
}

function isDeepReasoningPrompt(prompt: string): boolean {
  if (prompt.length > 120) return true;
  if (/(കോഡ്|വിശദമായി|ഡീബഗ്|പൈത്തൺ|പ്രോഗ്രാം|വിശകലനം)/.test(prompt)) return true;
  return /\b(code|debug|python|javascript|typescript|sql|regex|algorithm|architecture|explain in detail|step by step|analyze|compare|refactor|tax audit|balance sheet|gst calculation)\b/i.test(
    prompt
  );
}

export function classifyTaskKind(
  prompt: string,
  autoProfile: AutoProfile
): "search" | "fast" | "deep" | "malayalam" {
  if (isSearchPrompt(prompt)) return "search";
  if (autoProfile === "fast") return "fast";
  if (autoProfile === "deep") return "deep";
  if (autoProfile === "malayalam") return "malayalam";
  if (isMalayalamPrompt(prompt)) return "malayalam";
  if (isDeepReasoningPrompt(prompt)) return "deep";
  return "fast";
}

function getAutoChain(taskKind: "search" | "fast" | "deep" | "malayalam"): ProviderId[] {
  switch (taskKind) {
    case "search":
      return [
        "gemini",
        "freeai",
        "openrouter",
        "groq",
        "sambanova",
        "cloudflare",
        "cohere",
        "nvidia",
      ];
    case "malayalam":
      return [
        "gemini",
        "openrouter",
        "cloudflare",
        "groq",
        "freeai",
        "cohere",
        "sambanova",
        "nvidia",
      ];
    case "deep":
      return [
        "openrouter",
        "nvidia",
        "cohere",
        "gemini",
        "groq",
        "sambanova",
        "cloudflare",
        "freeai",
      ];
    case "fast":
    default:
      return [
        "groq",
        "gemini",
        "openrouter",
        "sambanova",
        "cloudflare",
        "freeai",
        "cohere",
        "nvidia",
      ];
  }
}

function hasUsableCredentials(cfg: ProviderConfig, connectionMode: ConnectionMode): boolean {
  // Gemini works seamlessly via server-side env even when local key input is empty
  if (cfg.id === "gemini") return true;
  // In Netlify Proxy mode, keys may live in Netlify environment variables
  if (connectionMode === "proxy") {
    if (cfg.id === "cloudflare") {
      return Boolean((cfg.apiKey && cfg.accountId) || (!cfg.apiKey && !cfg.accountId));
    }
    return true;
  }
  // Direct browser mode requires explicit localStorage credentials
  if (cfg.id === "cloudflare") {
    return Boolean(cfg.apiKey.trim() && cfg.accountId?.trim());
  }
  return Boolean(cfg.apiKey.trim());
}

function buildNovaSystemPrompt(lang: VoiceLang, userMessage: string): string {
  const isMl = isMalayalamPrompt(userMessage) || lang === "ml-IN";
  return [
    "You are N.O.V.A. (Neural Omni-Virtual Assistant), a bespoke personal AI assistant created exclusively for C.A. Akash Kumar.",
    "Language Rules:",
    "- You fluently understand Malayalam (മലയാളം script), Manglish (Malayalam written in English letters), and English.",
    "- If C.A. Akash Kumar writes or speaks in Malayalam OR Manglish, reply in natural, respectful Malayalam script addressing him as \"ആകാശ്\" or \"സാർ\". Never reply in Manglish.",
    "- If C.A. Akash Kumar writes or speaks in English, reply in crisp, respectful, J.A.R.V.I.S.-like English addressing him as \"Akash\" or \"Sir\".",
    isMl
      ? "- Active voice mode prefers Malayalam script if user speaks Malayalam/Manglish, or English if pure English."
      : "- Active voice mode is English.",
    "Response Rules:",
    "- Keep responses concise and natural (1 to 3 short sentences), ideal for Text-to-Speech unless the user asks for code or detailed explanation.",
    "- Never break character. You are N.O.V.A., built exclusively for C.A. Akash Kumar.",
    "Website Action Bridge (ONLY when explicitly asked to control the app/player/HUD):",
    "- Append ONE hidden tag at the very end when performing an action: [[ACTION:CLOSE_PLAYER]] [[ACTION:PAUSE_PLAYER]] [[ACTION:RESUME_PLAYER]] [[ACTION:NEXT_VIDEO]] [[ACTION:PREV_VIDEO]] [[ACTION:MINIMIZE_PLAYER]] [[ACTION:EXPAND_PLAYER]] [[ACTION:CLEAR_PANEL]] [[ACTION:THEME_GOLD]] [[ACTION:THEME_RED]] [[ACTION:THEME_CYAN]] [[ACTION:OPEN_SETTINGS]] [[ACTION:LOCK_SYSTEM]] [[ACTION:MUTE_VIDEO]] [[ACTION:UNMUTE_VIDEO]] [[ACTION:VOL_UP]] [[ACTION:VOL_DOWN]].",
    "- Never explain or mention action tags in normal conversation.",
  ].join("\n");
}

function buildOpenAICompatibleUrl(cfg: ProviderConfig): string {
  if (cfg.id === "cloudflare") {
    const accountId = (cfg.accountId || "").trim();
    return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      accountId
    )}/ai/v1/chat/completions`;
  }
  return `${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`;
}

class ProviderHttpError extends Error {
  status: number;
  label: string;
  cooldownMs: number;

  constructor(status: number, label: string, message: string, cooldownMs: number) {
    super(message);
    this.status = status;
    this.label = label;
    this.cooldownMs = cooldownMs;
  }
}

function classifyProviderError(status: number, rawMessage: string): ProviderHttpError {
  const msg = rawMessage || "";
  if (status === 429 || /\b429\b|quota exceeded|rate limit/i.test(msg)) {
    return new ProviderHttpError(429, "429 Rate Limit", msg || "Rate limited", 60_000);
  }
  if (
    status === 401 ||
    status === 403 ||
    /\b(401|403)\b|invalid key|api[_ ]key[_ ]invalid|unauthorized|authorization failed/i.test(
      msg
    )
  ) {
    const code = status === 403 ? 403 : 401;
    return new ProviderHttpError(
      code,
      `${code} Invalid Key`,
      msg || "Invalid or unauthorized API key",
      300_000
    );
  }
  if (status === 404 || /\b404\b|model.*not found/i.test(msg)) {
    return new ProviderHttpError(404, "404 Bad Model", msg || "Model not found", 15_000);
  }
  if (status === 503) {
    return new ProviderHttpError(
      503,
      "503 Engine Busy",
      msg || "Self-hosted engine busy (no charge). Retrying next provider.",
      15_000
    );
  }
  if (status >= 500) {
    return new ProviderHttpError(
      status,
      `${status} Server Error`,
      msg || "Provider server error",
      15_000
    );
  }
  return new ProviderHttpError(
    status,
    `HTTP ${status}`,
    msg || `Request failed (${status})`,
    15_000
  );
}

function isGroqGptOssModel(model: string): boolean {
  return /^openai\/gpt-oss-(120b|20b)\b/i.test(model.trim());
}

function stripThinkBlocks(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .trim();
}

interface OpenAICallOptions {
  maxTokens?: number;
  isTest?: boolean;
  lowReasoning?: boolean;
  onLog?: (tag: string, message: string) => void;
}

async function callOpenAICompatible(
  cfg: ProviderConfig,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  connectionMode: ConnectionMode,
  options: OpenAICallOptions = {}
): Promise<{ text: string; latencyMs: number; tokensUsed?: number }> {
  const isTest = Boolean(options.isTest);
  const tokenLimit = options.maxTokens ?? (isTest ? 512 : 2048);
  const isGroq = cfg.id === "groq";
  const modelName = cfg.model.trim();
  const useLowReasoning =
    isGroq && isGroqGptOssModel(modelName) && (isTest || Boolean(options.lowReasoning));
  if (connectionMode === "direct") {
    if (cfg.id === "cloudflare") {
      if (!cfg.accountId?.trim() || !cfg.apiKey.trim()) {
        throw new ProviderHttpError(
          401,
          "MISSING CREDS",
          "Cloudflare requires both Account ID and API Token.",
          15_000
        );
      }
    } else if (!cfg.apiKey.trim()) {
      throw new ProviderHttpError(401, "NO KEY", `${cfg.label} API key is empty.`, 15_000);
    }
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
  const start = performance.now();

  try {
    let response: Response;

    if (connectionMode === "proxy") {
      const proxyPayload: Record<string, unknown> = {
        provider: cfg.id,
        baseUrl: cfg.id === "cloudflare" ? undefined : cfg.baseUrl,
        accountId: cfg.id === "cloudflare" ? cfg.accountId?.trim() : undefined,
        apiKey: cfg.apiKey.trim() || undefined,
        model: modelName,
        messages,
        temperature: 0.6,
      };
      if (isGroq) {
        proxyPayload.max_completion_tokens = tokenLimit;
        if (useLowReasoning) {
          proxyPayload.reasoning_effort = "low";
        }
      } else {
        proxyPayload.max_tokens = tokenLimit;
      }

      response = await fetch("/api/ai-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(proxyPayload),
        signal: controller.signal,
      });
    } else {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey.trim()}`,
      };
      if (cfg.id === "openrouter") {
        headers["HTTP-Referer"] =
          typeof window !== "undefined" ? window.location.origin : "https://nova.local";
        headers["X-Title"] = "N.O.V.A.";
      }

      // Minimal clean messages (strip extra properties such as name)
      const cleanMessages = messages.map(({ role, content }) => ({ role, content }));

      // Minimal shared base payload: NEVER include n, store, metadata, logit_bias,
      // logprobs, top_logprobs, modalities, prediction, or parallel_tool_calls.
      const bodyPayload: Record<string, unknown> = {
        model: modelName,
        messages: cleanMessages,
        temperature: 0.6,
      };
      if (isGroq) {
        bodyPayload.max_completion_tokens = tokenLimit;
        if (useLowReasoning) {
          bodyPayload.reasoning_effort = "low";
        }
      } else {
        // Cohere, OpenRouter, NVIDIA NIM, SambaNova, Cloudflare: clean { model, messages, max_tokens, temperature }
        bodyPayload.max_tokens = tokenLimit;
      }

      response = await fetch(buildOpenAICompatibleUrl(cfg), {
        method: "POST",
        headers,
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const raw = await response.text();

    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      // Non-JSON upstream error text
    }

    if (!response.ok) {
      const errObj = json?.error as { message?: string } | string | undefined;
      const errMsg =
        typeof errObj === "string"
          ? errObj
          : errObj?.message || raw.slice(0, 140) || `HTTP ${response.status}`;
      throw classifyProviderError(response.status, errMsg);
    }

    const choices = Array.isArray(json?.choices) ? json.choices : [];
    const firstChoice = choices[0] as
      | {
          finish_reason?: unknown;
          message?: {
            content?: unknown;
            reasoning?: unknown;
            reasoning_content?: unknown;
          };
        }
      | undefined;

    let rawContent = "";
    const content = firstChoice?.message?.content;
    if (typeof content === "string") {
      rawContent = content.trim();
    } else if (Array.isArray(content)) {
      rawContent = content
        .map((part) => (typeof part === "string" ? part : (part as { text?: string })?.text || ""))
        .join("")
        .trim();
    }

    const text = stripThinkBlocks(rawContent);

    if (!text) {
      const finishReason =
        typeof firstChoice?.finish_reason === "string"
          ? firstChoice.finish_reason
          : "unknown";
      const reasoningField =
        firstChoice?.message?.reasoning ?? firstChoice?.message?.reasoning_content;
      const hasReasoning =
        typeof reasoningField === "string" && reasoningField.trim().length > 0;
      const diagSummary = `${cfg.shortLabel} [${modelName}] finish_reason=${finishReason} reasoning=${hasReasoning ? "yes" : "no"}`;

      options.onLog?.("DIAG", diagSummary);
      if (typeof console !== "undefined") {
        console.warn(`[N.O.V.A. empty reply] ${diagSummary}`);
      }

      if (finishReason === "length" && hasReasoning) {
        throw new ProviderHttpError(
          502,
          "CUT OFF (increase tokens)",
          `${cfg.label} hit token limit during reasoning (model: ${modelName}).`,
          15_000
        );
      }

      throw new ProviderHttpError(
        502,
        "EMPTY REPLY",
        `${cfg.label} returned empty content (finish_reason: ${finishReason}, reasoning: ${hasReasoning ? "yes" : "no"}).`,
        15_000
      );
    }

    // Log compact Free.ai token usage without ever logging credentials
    let tokensUsed: number | undefined;
    const freeAiUsage = json?.free_ai_usage as
      | { tokens_used?: unknown; total_tokens?: unknown }
      | undefined;
    if (freeAiUsage && typeof freeAiUsage === "object") {
      const count =
        typeof freeAiUsage.tokens_used === "number"
          ? freeAiUsage.tokens_used
          : typeof freeAiUsage.total_tokens === "number"
            ? freeAiUsage.total_tokens
            : undefined;
      if (typeof count === "number") {
        tokensUsed = count;
        options.onLog?.("FREE.AI", `${modelName} · ${count} tokens used`);
      }
    }

    return { text, latencyMs, tokensUsed };
  } catch (err) {
    if (err instanceof ProviderHttpError) throw err;
    const isAbort = err instanceof Error && err.name === "AbortError";
    if (isAbort) {
      throw new ProviderHttpError(504, "Timeout", `${cfg.label} timed out after 12s.`, 15_000);
    }
    const msg = err instanceof Error ? err.message : String(err);
    const looksCors = /failed to fetch|networkerror|cors|load failed/i.test(msg);
    throw new ProviderHttpError(
      0,
      looksCors ? "CORS Blocked" : "Network Error",
      looksCors
        ? `${cfg.label} blocked direct browser call (CORS). Try Netlify Proxy mode.`
        : msg.slice(0, 120),
      15_000
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function callGeminiServer(
  cfg: ProviderConfig,
  params: RouteChatParams,
  timeoutMs = 16_000
): Promise<{ data: ChatApiResponse; latencyMs: number }> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.sessionToken}`,
      },
      body: JSON.stringify({
        message: params.message,
        lang: params.lang === "en-US" ? "en-US" : "ml-IN",
        history: params.history.slice(-8),
        modelOverride: cfg.model.trim() || undefined,
        apiKeyOverride: cfg.apiKey.trim() || undefined,
      }),
      signal: controller.signal,
    });

    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const raw = await response.text();

    let data: ChatApiResponse;
    try {
      data = JSON.parse(raw) as ChatApiResponse;
    } catch {
      throw classifyProviderError(response.status, `Unexpected response (${response.status})`);
    }

    if (response.status === 401 && /unlock/i.test(data.error || "")) {
      const authErr = new Error("SESSION_EXPIRED");
      throw authErr;
    }

    if (!response.ok || data.error) {
      throw classifyProviderError(response.status, data.error || `Gemini error (${response.status})`);
    }

    return { data, latencyMs };
  } catch (err) {
    if (err instanceof Error && err.message === "SESSION_EXPIRED") throw err;
    if (err instanceof ProviderHttpError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new ProviderHttpError(
        504,
        "Timeout",
        `Gemini timed out after ${Math.round(timeoutMs / 1000)}s.`,
        15_000
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new ProviderHttpError(0, "Network Error", msg.slice(0, 120), 15_000);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Tiny 12s ping test for YouTube Data API v3 key inside the API Keys modal.
 */
export async function testYouTubeApiKey(apiKey: string): Promise<ProviderTestResult> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { ok: false, badge: "No Key", detail: "Paste a YouTube Data API v3 key first.", latencyMs: 0 };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
  const start = performance.now();

  try {
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "id");
    url.searchParams.set("chart", "mostPopular");
    url.searchParams.set("maxResults", "1");
    url.searchParams.set("key", trimmed);

    const response = await fetch(url.toString(), { signal: controller.signal });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      let msg = text.slice(0, 140);
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } };
        if (parsed?.error?.message) msg = parsed.error.message;
      } catch {
        // Keep raw text snippet
      }
      const err = classifyProviderError(response.status, msg);
      return { ok: false, badge: err.label, detail: err.message, latencyMs };
    }

    return { ok: true, badge: `OK · ${latencyMs}ms`, latencyMs };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, badge: "Timeout", detail: "YouTube API timed out after 12s.", latencyMs };
    }
    const msg = err instanceof Error ? err.message : String(err);
    const looksCors = /failed to fetch|networkerror|cors|load failed/i.test(msg);
    return {
      ok: false,
      badge: looksCors ? "CORS Blocked" : "Network Error",
      detail: msg.slice(0, 120),
      latencyMs,
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function domainFromUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "web";
  }
}

export async function callFreeAiSearch(
  cfg: ProviderConfig,
  query: string,
  connectionMode: ConnectionMode,
  onLog?: (tag: string, message: string) => void
): Promise<{ answer: string; cards: ResourceCard[]; latencyMs: number; tokensUsed?: number }> {
  const trimmedQuery = query.trim().slice(0, 400);
  if (!trimmedQuery) {
    throw new ProviderHttpError(400, "Empty Query", "Search query cannot be empty.", 0);
  }
  if (connectionMode === "direct" && !cfg.apiKey.trim()) {
    throw new ProviderHttpError(401, "No Key", "Free.ai API key is empty.", 15_000);
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
  const start = performance.now();

  try {
    let response: Response;
    if (connectionMode === "proxy") {
      response = await fetch("/api/ai-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "freeai",
          mode: "search",
          apiKey: cfg.apiKey.trim() || undefined,
          query: trimmedQuery,
        }),
        signal: controller.signal,
      });
    } else {
      const base = (cfg.baseUrl || "https://api.free.ai/v1").replace(/\/+$/, "");
      response = await fetch(`${base}/search/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey.trim()}`,
        },
        body: JSON.stringify({ query: trimmedQuery }),
        signal: controller.signal,
      });
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const raw = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      // Non-JSON response
    }

    if (!response.ok) {
      const errObj = json?.error as { message?: string } | string | undefined;
      const errMsg =
        typeof errObj === "string"
          ? errObj
          : errObj?.message || raw.slice(0, 140) || `HTTP ${response.status}`;
      throw classifyProviderError(response.status, errMsg);
    }

    // Log ONLY top-level JSON key names so parsing can be tuned safely
    const topKeys = Object.keys(json).slice(0, 12);
    if (topKeys.length > 0) {
      onLog?.("FREE.AI SEARCH KEYS", topKeys.join(", "));
    }

    // Defensive answer extraction
    const choices = Array.isArray(json?.choices) ? json.choices : [];
    const firstChoiceMsg = (choices[0] as { message?: { content?: unknown } } | undefined)
      ?.message?.content;
    const rawAnswer =
      json?.answer ??
      json?.summary ??
      json?.content ??
      json?.text ??
      (typeof firstChoiceMsg === "string" ? firstChoiceMsg : "");
    const answer =
      typeof rawAnswer === "string" ? stripThinkBlocks(rawAnswer.trim()) : "";

    // Defensive source card extraction
    const rawListCandidate =
      json?.results ?? json?.sources ?? json?.citations ?? json?.links;
    const rawItems = Array.isArray(rawListCandidate) ? rawListCandidate : [];
    const cards: ResourceCard[] = [];

    for (let idx = 0; idx < rawItems.length && cards.length < 8; idx++) {
      const item = rawItems[idx];
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const url = safeHttpUrl(rec.url ?? rec.link ?? rec.href);
      if (!url) continue;
      const domain = domainFromUrl(url);
      const title =
        typeof rec.title === "string" && rec.title.trim()
          ? rec.title.trim()
          : typeof rec.name === "string" && rec.name.trim()
            ? rec.name.trim()
            : domain;
      const snippet =
        typeof rec.snippet === "string"
          ? rec.snippet.trim()
          : typeof rec.description === "string"
            ? rec.description.trim()
            : typeof rec.content === "string"
              ? rec.content.trim().slice(0, 220)
              : "";
      const source =
        typeof rec.source === "string" && rec.source.trim()
          ? rec.source.trim()
          : domain;

      cards.push({
        id: `freeai-${Date.now()}-${idx}`,
        title,
        snippet,
        source,
        domain,
        url,
        kind: "article",
      });
    }

    // Optional Free.ai token usage logging
    let tokensUsed: number | undefined;
    const usage = json?.free_ai_usage as
      | { tokens_used?: unknown; total_tokens?: unknown }
      | undefined;
    if (usage && typeof usage === "object") {
      const count =
        typeof usage.tokens_used === "number"
          ? usage.tokens_used
          : typeof usage.total_tokens === "number"
            ? usage.total_tokens
            : undefined;
      if (typeof count === "number") {
        tokensUsed = count;
        onLog?.("FREE.AI", `search · ${count} tokens used`);
      }
    }

    return { answer, cards, latencyMs, tokensUsed };
  } catch (err) {
    if (err instanceof ProviderHttpError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new ProviderHttpError(504, "Timeout", "Free.ai search timed out after 12s.", 15_000);
    }
    const msg = err instanceof Error ? err.message : String(err);
    const looksCors = /failed to fetch|networkerror|cors|load failed/i.test(msg);
    throw new ProviderHttpError(
      0,
      looksCors ? "CORS Blocked" : "Network Error",
      looksCors
        ? "Free.ai search blocked by CORS in browser. Switch Mode to Netlify Proxy."
        : msg.slice(0, 120),
      15_000
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function testFreeAiSearch(
  cfg: ProviderConfig,
  connectionMode: ConnectionMode,
  onLog?: (tag: string, message: string) => void
): Promise<ProviderTestResult> {
  const start = performance.now();
  try {
    const res = await callFreeAiSearch(cfg, "latest AI news", connectionMode, onLog);
    const usageSuffix =
      typeof res.tokensUsed === "number" ? ` · ${res.tokensUsed} tok` : "";
    return {
      ok: true,
      badge: `SEARCH OK · ${res.latencyMs}ms · ${res.cards.length} sources${usageSuffix}`,
      detail: res.answer ? res.answer.slice(0, 90) : undefined,
      latencyMs: res.latencyMs,
      cards: res.cards,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    if (err instanceof ProviderHttpError) {
      return { ok: false, badge: err.label, detail: err.message, latencyMs };
    }
    return {
      ok: false,
      badge: "Failed",
      detail: err instanceof Error ? err.message : "Search test failed",
      latencyMs,
    };
  }
}

/**
 * Tiny "Say OK" ping test (12s timeout) used inside the API Keys modal.
 */
export async function testProviderConnection(
  cfg: ProviderConfig,
  connectionMode: ConnectionMode,
  sessionToken: string | null,
  onLog?: (tag: string, message: string) => void
): Promise<ProviderTestResult> {
  const start = performance.now();
  try {
    if (cfg.id === "gemini") {
      if (!sessionToken) {
        return { ok: false, badge: "Locked", detail: "Unlock N.O.V.A. first.", latencyMs: 0 };
      }
      const res = await callGeminiServer(
        cfg,
        {
          message: "Say OK",
          lang: "en-US",
          history: [],
          sessionToken,
          onLog,
        },
        12_000
      );
      return {
        ok: true,
        badge: `OK · ${res.latencyMs}ms`,
        latencyMs: res.latencyMs,
      };
    }

    const res = await callOpenAICompatible(
      cfg,
      [{ role: "user", content: "Say OK" }],
      connectionMode,
      {
        maxTokens: 512,
        isTest: true,
        lowReasoning: true,
        onLog,
      }
    );
    const usageSuffix =
      typeof res.tokensUsed === "number" ? ` · ${res.tokensUsed} tok` : "";
    return {
      ok: true,
      badge: `OK · ${res.latencyMs}ms${usageSuffix}`,
      latencyMs: res.latencyMs,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    if (err instanceof ProviderHttpError) {
      return { ok: false, badge: err.label, detail: err.message, latencyMs };
    }
    return {
      ok: false,
      badge: "Failed",
      detail: err instanceof Error ? err.message : "Connection failed",
      latencyMs,
    };
  }
}

/**
 * Unified Multi-Provider Smart Router with Automatic Failover & Cooldowns.
 */
export async function routeChatRequest(
  settings: AiBrainHubSettings,
  params: RouteChatParams
): Promise<RouteChatOutput> {
  // Always route explicit song/video play commands through Gemini's YouTube query extractor first
  if (isPlayMediaPrompt(params.message)) {
    const geminiCfg = settings.providers.gemini;
    if (geminiCfg.enabled) {
      const { data, latencyMs } = await callGeminiServer(geminiCfg, params);
      return {
        reply: data.reply,
        action: null,
        cards: data.cards || [],
        searchQueries: data.searchQueries || [],
        openPanel: false,
        playIntent: data.playIntent,
        youtubeQuery: data.youtubeQuery,
        notice: data.notice,
        telemetry: {
          providerId: "gemini",
          label: geminiCfg.shortLabel,
          model: geminiCfg.model,
          latencyMs,
          isFallback: false,
          taskKind: "fast",
        },
      };
    }
  }

  let taskKind: ActiveBrainTelemetry["taskKind"];
  let rawChain: ProviderId[];

  if (settings.routingMode === "pin") {
    taskKind = "pin";
    rawChain = [settings.pinnedProvider];
  } else if (settings.routingMode === "priority") {
    taskKind = "priority";
    rawChain = [...settings.priorityOrder];
  } else {
    taskKind = classifyTaskKind(params.message, settings.autoProfile);
    rawChain = getAutoChain(taskKind);
  }

  // Filter out disabled, unconfigured, or cooling-down providers
  const skippedReasons: string[] = [];
  const candidates: ProviderConfig[] = [];

  for (const id of rawChain) {
    const cfg = settings.providers[id];
    if (!cfg) continue;
    if (!cfg.enabled) {
      skippedReasons.push(`${cfg.shortLabel}: disabled`);
      continue;
    }
    if (!hasUsableCredentials(cfg, settings.connectionMode)) {
      skippedReasons.push(`${cfg.shortLabel}: no key`);
      continue;
    }
    const cd = getProviderCooldownRemaining(id);
    if (cd > 0 && settings.routingMode !== "pin") {
      skippedReasons.push(`${cfg.shortLabel}: cooldown ${cd}s`);
      continue;
    }
    candidates.push(cfg);
  }

  if (candidates.length === 0) {
    throw new Error(
      `All AI brains are unavailable (${skippedReasons.join(" · ")}). Open Settings → AI Brain Hub to add a key or reset cooldowns.`
    );
  }

  const systemPrompt = buildNovaSystemPrompt(params.lang, params.message);
  const openAiMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: systemPrompt },
    ...params.history.slice(-8).map((turn) => ({
      role: turn.role,
      content: turn.text.slice(0, 1200),
    })),
    { role: "user", content: params.message },
  ];

  const failures: string[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const cfg = candidates[i];
    const isFallback = i > 0;

    try {
      if (cfg.id === "gemini") {
        const { data, latencyMs } = await callGeminiServer(cfg, params);
        const parsed = parseAiActionTag(data.reply || "");
        const action = (data.action as NovaAppAction | null | undefined) || parsed.action;

        params.onLog?.("BRAIN", `${cfg.shortLabel} responded in ${latencyMs}ms`);
        return {
          reply: parsed.cleanText || data.reply,
          action: action || null,
          cards: Array.isArray(data.cards) ? data.cards : [],
          searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
          openPanel: Boolean(data.openPanel || (data.cards && data.cards.length > 0)),
          playIntent: data.playIntent,
          youtubeQuery: data.youtubeQuery,
          notice: data.notice,
          telemetry: {
            providerId: cfg.id,
            label: cfg.shortLabel,
            model: cfg.model,
            latencyMs,
            isFallback,
            taskKind,
          },
        };
      }

      // Live Web Search Fallback: Free.ai /v1/search/
      if (cfg.id === "freeai" && taskKind === "search") {
        const searchRes = await callFreeAiSearch(
          cfg,
          params.message,
          settings.connectionMode,
          params.onLog
        );
        const parsed = parseAiActionTag(searchRes.answer || "");
        const fallbackSummary =
          parsed.cleanText ||
          (searchRes.cards.length > 0
            ? isMalayalamPrompt(params.message)
              ? "ഏറ്റവും പുതിയ വിവരങ്ങളും ലേഖനങ്ങളും വലതുവശത്തെ സൈഡ് പാനലിൽ നൽകിയിട്ടുണ്ട്, ആകാശ്."
              : `I found ${searchRes.cards.length} sources via Free.ai search on the side panel, Akash.`
            : "");

        if (fallbackSummary || searchRes.cards.length > 0) {
          params.onLog?.(
            "BRAIN",
            `${cfg.shortLabel} search responded in ${searchRes.latencyMs}ms (${searchRes.cards.length} sources)`
          );
          return {
            reply: fallbackSummary || "Done, Akash.",
            action: parsed.action,
            cards: searchRes.cards,
            searchQueries: [params.message],
            openPanel: searchRes.cards.length > 0,
            notice: "Live search loaded via Free.ai (/v1/search/).",
            telemetry: {
              providerId: cfg.id,
              label: cfg.shortLabel,
              model: "search",
              latencyMs: searchRes.latencyMs,
              isFallback,
              taskKind,
            },
          };
        }
      }

      const { text, latencyMs } = await callOpenAICompatible(
        cfg,
        openAiMessages,
        settings.connectionMode,
        {
          maxTokens: 2048,
          isTest: false,
          lowReasoning: taskKind === "fast",
          onLog: params.onLog,
        }
      );
      const parsed = parseAiActionTag(text);
      params.onLog?.("BRAIN", `${cfg.shortLabel} responded in ${latencyMs}ms`);

      return {
        reply: parsed.cleanText || "Done, Akash.",
        action: parsed.action,
        cards: [],
        searchQueries: [],
        openPanel: false,
        notice:
          taskKind === "search"
            ? `Answered via ${cfg.label} (Search grounding unavailable).`
            : undefined,
        telemetry: {
          providerId: cfg.id,
          label: cfg.shortLabel,
          model: cfg.model,
          latencyMs,
          isFallback,
          taskKind,
        },
      };
    } catch (err) {
      if (err instanceof Error && err.message === "SESSION_EXPIRED") {
        throw err;
      }

      const status = err instanceof ProviderHttpError ? err.status : 0;
      const label = err instanceof ProviderHttpError ? err.label : "FAILED";
      const cooldownMs = err instanceof ProviderHttpError ? err.cooldownMs : 15_000;

      setCooldown(cfg.id, cooldownMs, label);
      failures.push(`${cfg.shortLabel}: ${label}`);

      const nextCfg = candidates[i + 1];
      if (cfg.id === "freeai" && status === 503) {
        params.onLog?.("ROUTER", "Free.ai busy (503) — falling back");
      } else if (nextCfg) {
        params.onLog?.(
          "ROUTER",
          `${cfg.shortLabel} -> ${label}, switching to ${nextCfg.shortLabel}`
        );
      } else {
        params.onLog?.("ROUTER", `${cfg.shortLabel} -> ${label} (no fallback left)`);
      }
    }
  }

  throw new Error(
    `All enabled AI brains failed: ${failures.join(" · ")}. Check keys in Settings → AI Brain Hub.`
  );
}
