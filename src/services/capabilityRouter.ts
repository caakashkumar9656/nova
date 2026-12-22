import {
  isMalayalamPrompt,
  loadAiBrainHubSettings,
  routeChatRequest,
} from "./aiRouter";
import type {
  AiBrainHubSettings,
  ConnectionMode,
  ProviderConfig,
} from "./aiRouter";
import type {
  AttachedFile,
  CapabilityType,
  NovaArtifact,
  VoiceLang,
} from "../types/nova";

type LogFn = (tag: string, message: string) => void;
type ProgressFn = (label: string | null) => void;

export interface CapabilityExecutionContext {
  prompt: string;
  capability: CapabilityType;
  lang: VoiceLang;
  sessionToken: string;
  attachedFile?: AttachedFile | null;
  sourceImageRef?: string | null; // data URI or URL of last generated image for edit/upscale/remove-bg
  history: Array<{ role: "user" | "assistant"; text: string }>;
  onLog?: LogFn;
  onProgress?: ProgressFn;
}

// ── Intent Detection (Malayalam, Manglish, English) ───────────────────────────

export function detectCapability(
  prompt: string,
  attachedFile?: AttachedFile | null,
  forcedTool?: CapabilityType | null
): CapabilityType {
  if (forcedTool) return forcedTool;

  const text = prompt.trim();

  if (attachedFile?.kind === "audio") {
    return "STT";
  }

  if (attachedFile?.kind === "image") {
    if (/(remove\s*bg|background\s*remove|erase\s*background|പശ്ചാത്തലം\s*മാറ്റ)/i.test(text)) {
      return "REMOVE_BG";
    }
    if (/(upscale|enhance|hd\s*ആക്ക|വലുതാക്ക)/i.test(text)) {
      return "UPSCALE";
    }
    if (/(edit|change|replace|add|make\s+it|മാറ്റൂ|എഡിറ്റ്)/i.test(text)) {
      return "IMAGE_EDIT";
    }
    return "OCR";
  }

  if (
    /(generate|create|draw|render|make|design)\s+(?:an?\s+)?(?:\S+\s+){0,3}(image|picture|photo|logo|poster|icon|art|illustration|wallpaper)\b/i.test(
      text
    ) ||
    /(image|picture|logo|poster|wallpaper)\s+(generate|create|draw)/i.test(text) ||
    /(ചിത്രം|ഇമേജ്|ഫോട്ടോ|ലോഗോ).*(ഉണ്ടാക്ക|വരയ്|സൃഷ്ടിക്ക|തരൂ|ചെയ്യ)|^(വരയ്ക്കൂ|ചിത്രം ഉണ്ടാക്കൂ)/i.test(
      text
    )
  ) {
    return "IMAGE_GEN";
  }

  if (/(remove\s*bg|remove\s+background|പശ്ചാത്തലം\s*നീക്ക)/i.test(text)) {
    return "REMOVE_BG";
  }

  if (/(upscale|enhance\s+image|ഇമേജ്\s*ക്വാളിറ്റി\s*കൂട്ട)/i.test(text)) {
    return "UPSCALE";
  }

  if (
    /(create|generate|make|compose)\s+(?:a\s+)?(?:\S+\s+){0,3}(music|beat|bgm|track|melody|jingle|audio\s*track)\b/i.test(
      text
    ) ||
    /(മ്യൂസിക്|bgm|ബിജിഎം|ബീറ്റ്).*(ഉണ്ടാക്ക|സൃഷ്ടിക്ക|തരൂ)/i.test(text)
  ) {
    return "MUSIC_GEN";
  }

  if (
    /(read\s+aloud|voice\s*clip|as\s+audio(\s+file)?|generate\s+speech|text\s*to\s*speech|tts)/i.test(
      text
    ) ||
    /(ഓഡിയോ\s*ആക്കി|വോയ്സ്\s*ക്ലിപ്പ്|ശബ്ദമാക്കി).*(താ|തരൂ|ഉണ്ടാക്ക)/i.test(text)
  ) {
    return "TTS";
  }

  if (
    /\b(translate|translation|in\s+(malayalam|english|hindi|tamil|arabic|french|spanish))\b/i.test(
      text
    ) ||
    /(തർജ്ജമ|പരിഭാഷ|വിവർത്തനം)/i.test(text)
  ) {
    return "TRANSLATE";
  }

  if (
    /(ന്യൂസ്|വാർത്ത|വാർത്തകൾ|ആർട്ടിക്കിൾ|ലേഖനം|ലേഖനങ്ങൾ|ഇന്നത്തെ|ലേറ്റസ്റ്റ്|കാലാവസ്ഥ|വില|മാർക്കറ്റ്|ഓഹരി)/.test(
      text
    ) ||
    /\b(news|article|articles|headline|headlines|latest|today|todays|today's|recent|search|find|lookup|look up|research|weather|stock|price|updates|vartha|varthakal)\b/i.test(
      text
    )
  ) {
    return "SEARCH";
  }

  return "CHAT";
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function logMediaKeys(
  onLog: LogFn | undefined,
  provider: string,
  status: number,
  obj: Record<string, unknown> | null,
  extra?: string
): void {
  const keys = obj ? Object.keys(obj).slice(0, 12).join(", ") : "binary";
  const tail = extra ? ` · ${extra}` : "";
  onLog?.("MEDIA", `${provider} · HTTP ${status} · keys: [${keys}]${tail}`);
}

function safeMediaUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const t = raw.trim();
  if (!t) return undefined;
  if (/^data:(image|audio)\//i.test(t)) return t;
  try {
    const u = new URL(t);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
    return undefined;
  } catch {
    return undefined;
  }
}

function normalizeBase64ToDataUri(raw: string, fallbackMime: string): string {
  const trimmed = raw.trim();
  if (/^data:/i.test(trimmed)) return trimmed;
  return `data:${fallbackMime};base64,${trimmed}`;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma !== -1 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function extractImageFromJson(
  json: Record<string, unknown>
): { url?: string; dataUri?: string; jobId?: string } {
  // Check job_id for async polling
  if (typeof json.job_id === "string" && json.job_id.trim()) {
    const immediate = extractDirectMediaField(json, "image/png");
    if (!immediate.url && !immediate.dataUri) {
      return { jobId: json.job_id.trim() };
    }
    return immediate;
  }
  return extractDirectMediaField(json, "image/jpeg");
}

function extractAudioFromJson(
  json: Record<string, unknown>
): { url?: string; dataUri?: string; jobId?: string } {
  if (typeof json.audio_url === "string") {
    const safe = safeMediaUrl(json.audio_url);
    if (safe) return { url: safe };
  }
  if (typeof json.job_id === "string" && json.job_id.trim()) {
    const immediate = extractDirectMediaField(json, "audio/mpeg");
    if (!immediate.url && !immediate.dataUri) {
      return { jobId: json.job_id.trim() };
    }
    return immediate;
  }
  return extractDirectMediaField(json, "audio/mpeg");
}

function extractDirectMediaField(
  json: Record<string, unknown>,
  defaultMime: string
): { url?: string; dataUri?: string } {
  // 1. Direct url fields
  for (const field of ["image_url", "audio_url", "url", "media_url"]) {
    const val = json[field];
    const safe = safeMediaUrl(val);
    if (safe) {
      return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
    }
  }

  // 2. data.output (string or array)
  const output = json.output;
  if (typeof output === "string") {
    const safe = safeMediaUrl(output);
    if (safe) return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
  } else if (Array.isArray(output) && output[0]) {
    const first = output[0];
    if (typeof first === "string") {
      const safe = safeMediaUrl(first);
      if (safe) return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
    } else if (first && typeof first === "object") {
      const rec = first as Record<string, unknown>;
      const safe = safeMediaUrl(rec.url ?? rec.image_url ?? rec.audio_url);
      if (safe) return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
    }
  }

  // 3. data.data?.[0]?.url | b64_json
  if (Array.isArray(json.data) && json.data[0] && typeof json.data[0] === "object") {
    const d0 = json.data[0] as Record<string, unknown>;
    const safe = safeMediaUrl(d0.url);
    if (safe) return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
    if (typeof d0.b64_json === "string" && d0.b64_json.trim()) {
      return { dataUri: normalizeBase64ToDataUri(d0.b64_json, defaultMime) };
    }
  }

  // 4. data.result?.image (Cloudflare Workers AI)
  if (json.result && typeof json.result === "object") {
    const resObj = json.result as Record<string, unknown>;
    const imgVal = resObj.image ?? resObj.audio ?? resObj.url;
    if (typeof imgVal === "string" && imgVal.trim()) {
      const safe = safeMediaUrl(imgVal);
      if (safe) return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
      return { dataUri: normalizeBase64ToDataUri(imgVal, defaultMime) };
    }
  }

  // 5. data.images?.[0]
  if (Array.isArray(json.images) && json.images[0]) {
    const im0 = json.images[0];
    if (typeof im0 === "string") {
      const safe = safeMediaUrl(im0);
      if (safe) return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
      return { dataUri: normalizeBase64ToDataUri(im0, defaultMime) };
    }
    if (im0 && typeof im0 === "object") {
      const rec = im0 as Record<string, unknown>;
      const safe = safeMediaUrl(rec.url);
      if (safe) return safe.startsWith("data:") ? { dataUri: safe } : { url: safe };
      if (typeof rec.b64_json === "string" && rec.b64_json.trim()) {
        return { dataUri: normalizeBase64ToDataUri(rec.b64_json, defaultMime) };
      }
      if (typeof rec.image === "string" && rec.image.trim()) {
        return { dataUri: normalizeBase64ToDataUri(rec.image, defaultMime) };
      }
    }
  }

  return {};
}

function logFreeAiUsageIfPresent(
  json: Record<string, unknown>,
  label: string,
  onLog?: LogFn
): void {
  const usage = json.free_ai_usage as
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
      onLog?.("FREE.AI", `${label} · ${count} tokens used`);
    }
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 22_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function pollFreeAiJob(
  cfg: ProviderConfig,
  jobId: string,
  kind: "image" | "audio",
  connectionMode: ConnectionMode,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<{ url?: string; dataUri?: string }> {
  const started = Date.now();
  const maxWaitMs = 60_000;

  while (Date.now() - started < maxWaitMs) {
    const elapsedSec = Math.max(1, Math.round((Date.now() - started) / 1000));
    onProgress?.(`Rendering... ${elapsedSec}s`);
    await new Promise((r) => window.setTimeout(r, 2000));

    let res: Response;
    if (connectionMode === "proxy") {
      res = await fetchWithTimeout(
        "/api/ai-proxy",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "freeai",
            mode: "status",
            jobId,
            apiKey: cfg.apiKey.trim() || undefined,
          }),
        },
        12_000
      );
    } else {
      res = await fetchWithTimeout(
        `https://api.free.ai/v1/status/${encodeURIComponent(jobId)}/`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${cfg.apiKey.trim()}` },
        },
        12_000
      );
    }

    if (!res.ok) continue;
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    logMediaKeys(onLog, "FREE.AI STATUS", res.status, json, String(json.status ?? ""));

    const media =
      kind === "image"
        ? extractDirectMediaField(json, "image/png")
        : extractDirectMediaField(json, "audio/mpeg");
    if (media.url || media.dataUri) {
      return media;
    }

    const status = String(json.status || "").toLowerCase();
    if (status === "failed" || status === "error") {
      throw new Error(
        typeof json.error === "string" ? json.error : "Free.ai async job failed."
      );
    }
  }

  throw new Error("Free.ai job timed out after 60s.");
}

function summarizeError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "AbortError") return "Timeout";
    if (/failed to fetch|networkerror|cors|load failed/i.test(err.message)) {
      return "CORS Blocked (try Netlify Proxy)";
    }
    return err.message.slice(0, 140);
  }
  return String(err).slice(0, 140);
}

// ── 1. Image Generation Adapters ──────────────────────────────────────────────

async function callFreeAiImageEndpoint(
  cfg: ProviderConfig,
  endpointPath:
    | "/v1/image/generate/"
    | "/v1/image/edit/"
    | "/v1/image/enhance/"
    | "/v1/image/remove-bg/",
  payload: Record<string, unknown>,
  connectionMode: ConnectionMode,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<{ url?: string; dataUri?: string; mimeType?: string }> {
  const modeMap: Record<string, string> = {
    "/v1/image/generate/": "image_generate",
    "/v1/image/edit/": "image_edit",
    "/v1/image/enhance/": "image_enhance",
    "/v1/image/remove-bg/": "image_remove_bg",
  };

  const res =
    connectionMode === "proxy"
      ? await fetchWithTimeout("/api/ai-proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "freeai",
            mode: modeMap[endpointPath],
            apiKey: cfg.apiKey.trim() || undefined,
            payload,
          }),
        })
      : await fetchWithTimeout(`https://api.free.ai${endpointPath}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.apiKey.trim()}`,
          },
          body: JSON.stringify(payload),
        });

  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    logMediaKeys(onLog, "FREE.AI", res.status, null, errText.slice(0, 60));
    throw new Error(`Free.ai HTTP ${res.status}: ${errText.slice(0, 100)}`);
  }

  if (ct.startsWith("image/")) {
    const blob = await res.blob();
    logMediaKeys(onLog, "FREE.AI", res.status, null, ct);
    return { url: URL.createObjectURL(blob), mimeType: ct };
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  logMediaKeys(onLog, "FREE.AI", res.status, json);
  logFreeAiUsageIfPresent(json, endpointPath, onLog);

  const parsed = extractImageFromJson(json);
  if (parsed.jobId) {
    const polled = await pollFreeAiJob(
      cfg,
      parsed.jobId,
      "image",
      connectionMode,
      onLog,
      onProgress
    );
    return polled;
  }
  if (!parsed.url && !parsed.dataUri) {
    throw new Error(
      `Free.ai returned no image field (keys: ${Object.keys(json).join(", ")})`
    );
  }
  return parsed;
}

async function callCloudflareImage(
  cfg: ProviderConfig,
  prompt: string,
  connectionMode: ConnectionMode,
  onLog?: LogFn
): Promise<{ url?: string; dataUri?: string; mimeType?: string; model: string }> {
  const model =
    cfg.imageModel?.trim() || "@cf/black-forest-labs/flux-1-schnell";
  const accountId = (cfg.accountId || "").trim();

  if (connectionMode === "direct" && (!accountId || !cfg.apiKey.trim())) {
    throw new Error("Cloudflare requires both Account ID and API Token.");
  }

  const payload = { prompt, steps: 4 };
  const res =
    connectionMode === "proxy"
      ? await fetchWithTimeout("/api/ai-proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "cloudflare",
            mode: "cf_run",
            accountId: accountId || undefined,
            apiKey: cfg.apiKey.trim() || undefined,
            model,
            payload,
          }),
        })
      : await fetchWithTimeout(
          `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
            accountId
          )}/ai/run/${model}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${cfg.apiKey.trim()}`,
            },
            body: JSON.stringify(payload),
          }
        );

  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloudflare HTTP ${res.status}: ${errText.slice(0, 100)}`);
  }

  if (ct.startsWith("image/")) {
    const blob = await res.blob();
    logMediaKeys(onLog, "CF-AI", res.status, null, ct);
    return { url: URL.createObjectURL(blob), mimeType: ct, model };
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  logMediaKeys(onLog, "CF-AI", res.status, json);

  const parsed = extractDirectMediaField(json, "image/jpeg");
  if (!parsed.url && !parsed.dataUri) {
    throw new Error("Cloudflare returned no image payload.");
  }
  return { ...parsed, mimeType: "image/jpeg", model };
}

async function callOpenRouterImage(
  cfg: ProviderConfig,
  prompt: string,
  connectionMode: ConnectionMode,
  onLog?: LogFn
): Promise<{ url?: string; dataUri?: string; model: string }> {
  const model = cfg.imageModel?.trim() || "";
  if (!model) throw new Error("OpenRouter image model ID not set.");

  const bodyPayload = { model, prompt };
  const res =
    connectionMode === "proxy"
      ? await fetchWithTimeout("/api/ai-proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "openrouter",
            mode: "images",
            apiKey: cfg.apiKey.trim() || undefined,
            payload: bodyPayload,
          }),
        })
      : await fetchWithTimeout("https://openrouter.ai/api/v1/images", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.apiKey.trim()}`,
            "HTTP-Referer":
              typeof window !== "undefined" ? window.location.origin : "https://nova.local",
            "X-Title": "N.O.V.A.",
          },
          body: JSON.stringify(bodyPayload),
        });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenRouter HTTP ${res.status}: ${errText.slice(0, 100)}`);
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  logMediaKeys(onLog, "OPENROUTER", res.status, json);
  const parsed = extractImageFromJson(json);
  if (!parsed.url && !parsed.dataUri) {
    throw new Error("OpenRouter returned no image URL.");
  }
  return { ...parsed, model };
}

async function callNvidiaImageProxy(
  cfg: ProviderConfig,
  prompt: string,
  onLog?: LogFn
): Promise<{ url?: string; dataUri?: string; model: string }> {
  const model = cfg.imageModel?.trim() || "";
  if (!model) throw new Error("NVIDIA image model ID not set.");

  const res = await fetchWithTimeout("/api/ai-proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: "nvidia_image",
      mode: "nvidia_image",
      apiKey: cfg.apiKey.trim() || undefined,
      model,
      payload: { prompt },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`NVIDIA HTTP ${res.status}: ${errText.slice(0, 100)}`);
  }
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (ct.startsWith("image/")) {
    const blob = await res.blob();
    logMediaKeys(onLog, "NVIDIA", res.status, null, ct);
    return { url: URL.createObjectURL(blob), model };
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  logMediaKeys(onLog, "NVIDIA", res.status, json);
  const parsed = extractImageFromJson(json);
  if (!parsed.url && !parsed.dataUri) {
    throw new Error("NVIDIA returned no image payload.");
  }
  return { ...parsed, model };
}

export async function runImageGen(
  prompt: string,
  hub: AiBrainHubSettings,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<NovaArtifact> {
  const errors: string[] = [];
  onProgress?.("Generating image...");

  // 1. Free.ai
  const freeAi = hub.providers.freeai;
  if (freeAi?.enabled && (freeAi.apiKey.trim() || hub.connectionMode === "proxy")) {
    try {
      const model = freeAi.imageModel?.trim() || "sdxl";
      const out = await callFreeAiImageEndpoint(
        freeAi,
        "/v1/image/generate/",
        { prompt, model, aspect_ratio: "1:1" },
        hub.connectionMode,
        onLog,
        onProgress
      );
      onProgress?.(null);
      return {
        id: makeId("img"),
        type: "image",
        capability: "IMAGE_GEN",
        provider: "Free.ai",
        model,
        prompt,
        url: out.url,
        dataUri: out.dataUri,
        mimeType: out.mimeType || "image/png",
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`Free.ai: ${summarizeError(err)}`);
    }
  }

  // 2. Cloudflare Workers AI
  const cf = hub.providers.cloudflare;
  if (
    cf?.enabled &&
    ((cf.apiKey.trim() && cf.accountId?.trim()) || hub.connectionMode === "proxy")
  ) {
    try {
      const out = await callCloudflareImage(cf, prompt, hub.connectionMode, onLog);
      onProgress?.(null);
      return {
        id: makeId("img"),
        type: "image",
        capability: "IMAGE_GEN",
        provider: "Cloudflare AI",
        model: out.model,
        prompt,
        url: out.url,
        dataUri: out.dataUri,
        mimeType: out.mimeType || "image/jpeg",
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`Cloudflare: ${summarizeError(err)}`);
    }
  }

  // 3. NVIDIA NIM (ONLY when Netlify Proxy mode is ON + user set imageModel)
  const nv = hub.providers.nvidia;
  if (nv?.enabled && hub.connectionMode === "proxy" && nv.imageModel?.trim()) {
    try {
      const out = await callNvidiaImageProxy(nv, prompt, onLog);
      onProgress?.(null);
      return {
        id: makeId("img"),
        type: "image",
        capability: "IMAGE_GEN",
        provider: "NVIDIA NIM",
        model: out.model,
        prompt,
        url: out.url,
        dataUri: out.dataUri,
        mimeType: "image/jpeg",
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`NVIDIA: ${summarizeError(err)}`);
    }
  }

  // 4. OpenRouter (ONLY if user explicitly configured an imageModel)
  const or = hub.providers.openrouter;
  if (
    or?.enabled &&
    or.imageModel?.trim() &&
    (or.apiKey.trim() || hub.connectionMode === "proxy")
  ) {
    try {
      const out = await callOpenRouterImage(or, prompt, hub.connectionMode, onLog);
      onProgress?.(null);
      return {
        id: makeId("img"),
        type: "image",
        capability: "IMAGE_GEN",
        provider: "OpenRouter",
        model: out.model,
        prompt,
        url: out.url,
        dataUri: out.dataUri,
        mimeType: "image/png",
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`OpenRouter: ${summarizeError(err)}`);
    }
  }

  onProgress?.(null);

  if (errors.length === 0) {
    errors.push(
      "No image provider configured. Add a Free.ai key or Cloudflare Account ID + API Token in API KEYS."
    );
  }

  const showProxyHint =
    hub.connectionMode === "direct" && errors.some((e) => /CORS/i.test(e));

  return {
    id: makeId("err"),
    type: "error",
    capability: "IMAGE_GEN",
    provider: "Image Router",
    model: "fallback-chain",
    prompt,
    text: "Image generation failed across all configured providers.",
    errorDetails: errors,
    showProxyHint,
    createdAt: Date.now(),
  };
}

export async function runTestImage(
  cfg: ProviderConfig,
  connectionMode: ConnectionMode,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<NovaArtifact> {
  const prompt = "neon cyan arc reactor icon, dark sci-fi HUD style, clean vector";
  try {
    if (cfg.id === "freeai") {
      const model = cfg.imageModel?.trim() || "sdxl";
      const out = await callFreeAiImageEndpoint(
        cfg,
        "/v1/image/generate/",
        { prompt, model, aspect_ratio: "1:1" },
        connectionMode,
        onLog,
        onProgress
      );
      return {
        id: makeId("img"),
        type: "image",
        capability: "IMAGE_GEN",
        provider: "Free.ai",
        model,
        prompt,
        url: out.url,
        dataUri: out.dataUri,
        mimeType: out.mimeType || "image/png",
        createdAt: Date.now(),
      };
    }
    if (cfg.id === "cloudflare") {
      const out = await callCloudflareImage(cfg, prompt, connectionMode, onLog);
      return {
        id: makeId("img"),
        type: "image",
        capability: "IMAGE_GEN",
        provider: "Cloudflare AI",
        model: out.model,
        prompt,
        url: out.url,
        dataUri: out.dataUri,
        mimeType: out.mimeType || "image/jpeg",
        createdAt: Date.now(),
      };
    }
    throw new Error(`Test image not supported for ${cfg.label}.`);
  } catch (err) {
    return {
      id: makeId("err"),
      type: "error",
      capability: "IMAGE_GEN",
      provider: cfg.label,
      model: cfg.imageModel || "image",
      prompt,
      text: `${cfg.label} image test failed.`,
      errorDetails: [summarizeError(err)],
      showProxyHint: connectionMode === "direct",
      createdAt: Date.now(),
    };
  } finally {
    onProgress?.(null);
  }
}

// ── 2. Image Edit / Upscale / Remove BG (Free.ai) ────────────────────────────

export async function runImageTransform(
  capability: "IMAGE_EDIT" | "UPSCALE" | "REMOVE_BG",
  prompt: string,
  imageInput: string,
  hub: AiBrainHubSettings,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<NovaArtifact> {
  const freeAi = hub.providers.freeai;
  if (!freeAi?.enabled || (!freeAi.apiKey.trim() && hub.connectionMode !== "proxy")) {
    return {
      id: makeId("err"),
      type: "error",
      capability,
      provider: "Free.ai",
      model: "image-tool",
      prompt,
      text: "Free.ai API key is required for image editing, upscaling, and background removal.",
      errorDetails: ["Add your Free.ai key in API KEYS → Free.ai."],
      createdAt: Date.now(),
    };
  }

  const endpointMap = {
    IMAGE_EDIT: "/v1/image/edit/",
    UPSCALE: "/v1/image/enhance/",
    REMOVE_BG: "/v1/image/remove-bg/",
  } as const;

  try {
    onProgress?.(`Processing ${capability.toLowerCase().replace("_", " ")}...`);
    const payload: Record<string, unknown> = { image: imageInput };
    if (capability === "IMAGE_EDIT") payload.prompt = prompt;

    const out = await callFreeAiImageEndpoint(
      freeAi,
      endpointMap[capability],
      payload,
      hub.connectionMode,
      onLog,
      onProgress
    );
    return {
      id: makeId("img"),
      type: "image",
      capability,
      provider: "Free.ai",
      model: capability.toLowerCase(),
      prompt,
      url: out.url,
      dataUri: out.dataUri,
      mimeType: out.mimeType || "image/png",
      createdAt: Date.now(),
    };
  } catch (err) {
    return {
      id: makeId("err"),
      type: "error",
      capability,
      provider: "Free.ai",
      model: capability.toLowerCase(),
      prompt,
      text: `${capability} failed.`,
      errorDetails: [summarizeError(err)],
      showProxyHint: hub.connectionMode === "direct" && /CORS/i.test(summarizeError(err)),
      createdAt: Date.now(),
    };
  } finally {
    onProgress?.(null);
  }
}

// ── 3. TTS & Music Generation ────────────────────────────────────────────────

export async function runTts(
  text: string,
  hub: AiBrainHubSettings,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<NovaArtifact> {
  const errors: string[] = [];
  onProgress?.("Synthesizing audio...");

  // 1. Free.ai /v1/tts/ (kokoro)
  const freeAi = hub.providers.freeai;
  if (freeAi?.enabled && (freeAi.apiKey.trim() || hub.connectionMode === "proxy")) {
    try {
      const payload = { text: text.slice(0, 1000), model: "kokoro" };
      const res =
        hub.connectionMode === "proxy"
          ? await fetchWithTimeout("/api/ai-proxy", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                provider: "freeai",
                mode: "tts",
                apiKey: freeAi.apiKey.trim() || undefined,
                payload,
              }),
            })
          : await fetchWithTimeout("https://api.free.ai/v1/tts/", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${freeAi.apiKey.trim()}`,
              },
              body: JSON.stringify(payload),
            });

      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (ct.startsWith("audio/")) {
        const blob = await res.blob();
        logMediaKeys(onLog, "FREE.AI TTS", res.status, null, ct);
        onProgress?.(null);
        return {
          id: makeId("aud"),
          type: "audio",
          capability: "TTS",
          provider: "Free.ai",
          model: "kokoro",
          prompt: text,
          url: URL.createObjectURL(blob),
          mimeType: ct,
          createdAt: Date.now(),
        };
      }
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      logMediaKeys(onLog, "FREE.AI TTS", res.status, json);
      logFreeAiUsageIfPresent(json, "tts", onLog);
      const parsed = extractAudioFromJson(json);
      const media = parsed.jobId
        ? await pollFreeAiJob(freeAi, parsed.jobId, "audio", hub.connectionMode, onLog, onProgress)
        : parsed;
      if (media.url || media.dataUri) {
        onProgress?.(null);
        return {
          id: makeId("aud"),
          type: "audio",
          capability: "TTS",
          provider: "Free.ai",
          model: "kokoro",
          prompt: text,
          url: media.url,
          dataUri: media.dataUri,
          mimeType: "audio/mpeg",
          createdAt: Date.now(),
        };
      }
      throw new Error("No audio URL returned.");
    } catch (err) {
      errors.push(`Free.ai TTS: ${summarizeError(err)}`);
    }
  }

  // 2. Groq /openai/v1/audio/speech (canopylabs/orpheus-v1-english, <=200 chars, binary WAV)
  const groq = hub.providers.groq;
  if (groq?.enabled && (groq.apiKey.trim() || hub.connectionMode === "proxy")) {
    try {
      const payload = {
        model: "canopylabs/orpheus-v1-english",
        input: text.slice(0, 200),
        voice: "autumn",
        response_format: "wav",
      };
      const res =
        hub.connectionMode === "proxy"
          ? await fetchWithTimeout("/api/ai-proxy", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                provider: "groq",
                mode: "audio_speech",
                apiKey: groq.apiKey.trim() || undefined,
                payload,
              }),
            })
          : await fetchWithTimeout("https://api.groq.com/openai/v1/audio/speech", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${groq.apiKey.trim()}`,
              },
              body: JSON.stringify(payload),
            });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = (res.headers.get("content-type") || "audio/wav").toLowerCase();
      const blob = await res.blob();
      logMediaKeys(onLog, "GROQ TTS", res.status, null, ct);
      onProgress?.(null);
      return {
        id: makeId("aud"),
        type: "audio",
        capability: "TTS",
        provider: "GroqCloud",
        model: "orpheus-v1-english",
        prompt: text.slice(0, 200),
        url: URL.createObjectURL(blob),
        mimeType: ct,
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`Groq TTS: ${summarizeError(err)}`);
    }
  }

  onProgress?.(null);
  return {
    id: makeId("err"),
    type: "error",
    capability: "TTS",
    provider: "Audio Router",
    model: "tts",
    prompt: text,
    text: "Text-to-Speech generation failed.",
    errorDetails:
      errors.length > 0
        ? errors
        : ["Add a Free.ai or GroqCloud API key in API KEYS to generate audio clips."],
    showProxyHint: hub.connectionMode === "direct" && errors.some((e) => /CORS/i.test(e)),
    createdAt: Date.now(),
  };
}

export async function runMusicGen(
  prompt: string,
  hub: AiBrainHubSettings,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<NovaArtifact> {
  const freeAi = hub.providers.freeai;
  if (!freeAi?.enabled || (!freeAi.apiKey.trim() && hub.connectionMode !== "proxy")) {
    return {
      id: makeId("err"),
      type: "error",
      capability: "MUSIC_GEN",
      provider: "Free.ai",
      model: "music",
      prompt,
      text: "Free.ai API key is required for music generation.",
      errorDetails: ["Add your Free.ai key in API KEYS → Free.ai."],
      createdAt: Date.now(),
    };
  }

  try {
    onProgress?.("Composing music...");
    const payload = { prompt, duration: 15 };
    const res =
      hub.connectionMode === "proxy"
        ? await fetchWithTimeout(
            "/api/ai-proxy",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                provider: "freeai",
                mode: "music_generate",
                apiKey: freeAi.apiKey.trim() || undefined,
                payload,
              }),
            },
            30_000
          )
        : await fetchWithTimeout(
            "https://api.free.ai/v1/music/generate/",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${freeAi.apiKey.trim()}`,
              },
              body: JSON.stringify(payload),
            },
            30_000
          );

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (ct.startsWith("audio/")) {
      const blob = await res.blob();
      logMediaKeys(onLog, "FREE.AI MUSIC", res.status, null, ct);
      return {
        id: makeId("aud"),
        type: "audio",
        capability: "MUSIC_GEN",
        provider: "Free.ai",
        model: "music",
        prompt,
        url: URL.createObjectURL(blob),
        mimeType: ct,
        createdAt: Date.now(),
      };
    }

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    logMediaKeys(onLog, "FREE.AI MUSIC", res.status, json);
    logFreeAiUsageIfPresent(json, "music", onLog);
    const parsed = extractAudioFromJson(json);
    const media = parsed.jobId
      ? await pollFreeAiJob(freeAi, parsed.jobId, "audio", hub.connectionMode, onLog, onProgress)
      : parsed;

    if (!media.url && !media.dataUri) {
      throw new Error("Free.ai returned no audio URL.");
    }
    return {
      id: makeId("aud"),
      type: "audio",
      capability: "MUSIC_GEN",
      provider: "Free.ai",
      model: "music",
      prompt,
      url: media.url,
      dataUri: media.dataUri,
      mimeType: "audio/mpeg",
      createdAt: Date.now(),
    };
  } catch (err) {
    return {
      id: makeId("err"),
      type: "error",
      capability: "MUSIC_GEN",
      provider: "Free.ai",
      model: "music",
      prompt,
      text: "Music generation failed.",
      errorDetails: [summarizeError(err)],
      showProxyHint: hub.connectionMode === "direct" && /CORS/i.test(summarizeError(err)),
      createdAt: Date.now(),
    };
  } finally {
    onProgress?.(null);
  }
}

// ── 4. Audio Transcription (STT) ──────────────────────────────────────────────

export async function runStt(
  file: File,
  hub: AiBrainHubSettings,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<NovaArtifact> {
  const errors: string[] = [];
  onProgress?.("Transcribing audio...");

  // 1. Groq Whisper (whisper-large-v3-turbo)
  const groq = hub.providers.groq;
  if (groq?.enabled && (groq.apiKey.trim() || hub.connectionMode === "proxy")) {
    try {
      let res: Response;
      if (hub.connectionMode === "proxy") {
        const b64 = await fileToBase64(file);
        res = await fetchWithTimeout(
          "/api/ai-proxy",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              provider: "groq",
              mode: "audio_transcribe",
              apiKey: groq.apiKey.trim() || undefined,
              model: "whisper-large-v3-turbo",
              fileBase64: b64,
              fileName: file.name,
              mimeType: file.type || "audio/mpeg",
            }),
          },
          30_000
        );
      } else {
        const form = new FormData();
        form.append("file", file, file.name);
        form.append("model", "whisper-large-v3-turbo");
        res = await fetchWithTimeout(
          "https://api.groq.com/openai/v1/audio/transcriptions",
          {
            method: "POST",
            headers: { Authorization: `Bearer ${groq.apiKey.trim()}` },
            body: form,
          },
          30_000
        );
      }

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      logMediaKeys(onLog, "GROQ STT", res.status, json);
      const transcript = typeof json.text === "string" ? json.text.trim() : "";
      if (!transcript) throw new Error("Empty transcript.");
      onProgress?.(null);
      return {
        id: makeId("txt"),
        type: "text",
        capability: "STT",
        provider: "GroqCloud",
        model: "whisper-large-v3-turbo",
        prompt: file.name,
        text: transcript,
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`Groq STT: ${summarizeError(err)}`);
    }
  }

  // 2. Free.ai /v1/stt/transcribe/
  const freeAi = hub.providers.freeai;
  if (freeAi?.enabled && (freeAi.apiKey.trim() || hub.connectionMode === "proxy")) {
    try {
      let res: Response;
      if (hub.connectionMode === "proxy") {
        const b64 = await fileToBase64(file);
        res = await fetchWithTimeout("/api/ai-proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "freeai",
            mode: "stt",
            apiKey: freeAi.apiKey.trim() || undefined,
            fileBase64: b64,
            fileName: file.name,
            mimeType: file.type || "audio/mpeg",
          }),
        });
      } else {
        const form = new FormData();
        form.append("file", file, file.name);
        res = await fetchWithTimeout("https://api.free.ai/v1/stt/transcribe/", {
          method: "POST",
          headers: { Authorization: `Bearer ${freeAi.apiKey.trim()}` },
          body: form,
        });
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      logMediaKeys(onLog, "FREE.AI STT", res.status, json);
      const transcript =
        typeof json.text === "string"
          ? json.text.trim()
          : typeof json.transcript === "string"
            ? json.transcript.trim()
            : "";
      if (!transcript) throw new Error("Empty transcript.");
      onProgress?.(null);
      return {
        id: makeId("txt"),
        type: "text",
        capability: "STT",
        provider: "Free.ai",
        model: "stt",
        prompt: file.name,
        text: transcript,
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`Free.ai STT: ${summarizeError(err)}`);
    }
  }

  onProgress?.(null);
  return {
    id: makeId("err"),
    type: "error",
    capability: "STT",
    provider: "STT Router",
    model: "transcribe",
    prompt: file.name,
    text: "Audio transcription failed.",
    errorDetails:
      errors.length > 0
        ? errors
        : ["Add a GroqCloud or Free.ai API key in API KEYS for audio transcription."],
    showProxyHint: hub.connectionMode === "direct" && errors.some((e) => /CORS/i.test(e)),
    createdAt: Date.now(),
  };
}

// ── 5. OCR / Vision ───────────────────────────────────────────────────────────

export async function runOcrVision(
  prompt: string,
  file: File,
  hub: AiBrainHubSettings,
  sessionToken: string,
  onLog?: LogFn,
  onProgress?: ProgressFn
): Promise<NovaArtifact> {
  const errors: string[] = [];
  onProgress?.("Analyzing image...");
  const base64 = await fileToBase64(file);
  const mime = file.type || "image/png";
  const ask = prompt.trim() || "Extract all readable text and describe this image concisely.";

  // 1. Gemini Vision via server endpoint
  const gemini = hub.providers.gemini;
  if (gemini?.enabled && sessionToken) {
    try {
      const res = await fetchWithTimeout("/api/vision", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          prompt: ask,
          imageBase64: base64,
          mimeType: mime,
          modelOverride: gemini.model || undefined,
          apiKeyOverride: gemini.apiKey.trim() || undefined,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { text?: string; model?: string };
        if (json.text) {
          onLog?.("MEDIA", `GEMINI VISION · HTTP ${res.status}`);
          onProgress?.(null);
          return {
            id: makeId("txt"),
            type: "text",
            capability: "OCR",
            provider: "Google Gemini",
            model: json.model || gemini.model,
            prompt: ask,
            text: json.text,
            createdAt: Date.now(),
          };
        }
      } else {
        errors.push(`Gemini Vision: HTTP ${res.status}`);
      }
    } catch (err) {
      errors.push(`Gemini Vision: ${summarizeError(err)}`);
    }
  }

  // 2. Free.ai /v1/ocr/
  const freeAi = hub.providers.freeai;
  if (freeAi?.enabled && (freeAi.apiKey.trim() || hub.connectionMode === "proxy")) {
    try {
      const payload = { image: `data:${mime};base64,${base64}` };
      const res =
        hub.connectionMode === "proxy"
          ? await fetchWithTimeout("/api/ai-proxy", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                provider: "freeai",
                mode: "ocr",
                apiKey: freeAi.apiKey.trim() || undefined,
                payload,
              }),
            })
          : await fetchWithTimeout("https://api.free.ai/v1/ocr/", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${freeAi.apiKey.trim()}`,
              },
              body: JSON.stringify(payload),
            });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      logMediaKeys(onLog, "FREE.AI OCR", res.status, json);
      const text =
        typeof json.text === "string"
          ? json.text.trim()
          : typeof json.content === "string"
            ? json.content.trim()
            : "";
      if (!text) throw new Error("No text extracted.");
      onProgress?.(null);
      return {
        id: makeId("txt"),
        type: "text",
        capability: "OCR",
        provider: "Free.ai",
        model: "ocr",
        prompt: ask,
        text,
        createdAt: Date.now(),
      };
    } catch (err) {
      errors.push(`Free.ai OCR: ${summarizeError(err)}`);
    }
  }

  onProgress?.(null);
  return {
    id: makeId("err"),
    type: "error",
    capability: "OCR",
    provider: "Vision Router",
    model: "ocr",
    prompt: ask,
    text: "Image analysis / OCR failed.",
    errorDetails: errors,
    showProxyHint: hub.connectionMode === "direct" && errors.some((e) => /CORS/i.test(e)),
    createdAt: Date.now(),
  };
}

// ── 6. Translation (Free.ai → active chat LLM fallback) ──────────────────────

export async function runTranslate(
  prompt: string,
  hub: AiBrainHubSettings,
  ctx: CapabilityExecutionContext
): Promise<NovaArtifact> {
  const freeAi = hub.providers.freeai;
  const targetLang = isMalayalamPrompt(prompt) ? "English" : "Malayalam";

  if (freeAi?.enabled && (freeAi.apiKey.trim() || hub.connectionMode === "proxy")) {
    try {
      const payload = { text: prompt, target_language: targetLang };
      const res =
        hub.connectionMode === "proxy"
          ? await fetchWithTimeout("/api/ai-proxy", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                provider: "freeai",
                mode: "translate",
                apiKey: freeAi.apiKey.trim() || undefined,
                payload,
              }),
            })
          : await fetchWithTimeout("https://api.free.ai/v1/translate/", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${freeAi.apiKey.trim()}`,
              },
              body: JSON.stringify(payload),
            });

      if (res.ok) {
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        logMediaKeys(ctx.onLog, "FREE.AI TRANSLATE", res.status, json);
        const translated =
          typeof json.translation === "string"
            ? json.translation
            : typeof json.translated_text === "string"
              ? json.translated_text
              : typeof json.text === "string"
                ? json.text
                : "";
        if (translated.trim()) {
          return {
            id: makeId("txt"),
            type: "text",
            capability: "TRANSLATE",
            provider: "Free.ai",
            model: "translate",
            prompt,
            text: translated.trim(),
            createdAt: Date.now(),
          };
        }
      }
    } catch {
      // Fall back to active chat LLM seamlessly
    }
  }

  const chatRes = await routeChatRequest(hub, {
    message: prompt,
    lang: ctx.lang,
    history: ctx.history,
    sessionToken: ctx.sessionToken,
    onLog: ctx.onLog,
  });
  return {
    id: makeId("txt"),
    type: "text",
    capability: "TRANSLATE",
    provider: chatRes.telemetry.label,
    model: chatRes.telemetry.model,
    prompt,
    text: chatRes.reply,
    createdAt: Date.now(),
  };
}

// ── Code Block Extractor for Output Studio ────────────────────────────────────

export function extractCodeArtifactFromReply(
  reply: string,
  provider: string,
  model: string,
  prompt: string
): NovaArtifact | null {
  const match = reply.match(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/);
  if (!match) return null;
  const language = (match[1] || "text").toLowerCase();
  const code = match[2].trim();
  if (!code) return null;
  return {
    id: makeId("code"),
    type: "code",
    capability: "CHAT",
    provider,
    model,
    prompt,
    text: code,
    language,
    createdAt: Date.now(),
  };
}

// ── Unified Dispatcher ────────────────────────────────────────────────────────

export async function executeCapability(
  ctx: CapabilityExecutionContext
): Promise<NovaArtifact> {
  const hub = loadAiBrainHubSettings();

  switch (ctx.capability) {
    case "IMAGE_GEN":
      return runImageGen(ctx.prompt, hub, ctx.onLog, ctx.onProgress);
    case "IMAGE_EDIT":
    case "UPSCALE":
    case "REMOVE_BG": {
      let inputImg = ctx.sourceImageRef || "";
      if (ctx.attachedFile?.kind === "image") {
        const b64 = await fileToBase64(ctx.attachedFile.file);
        inputImg = `data:${ctx.attachedFile.mimeType};base64,${b64}`;
      }
      if (!inputImg) {
        return {
          id: makeId("err"),
          type: "error",
          capability: ctx.capability,
          provider: "Image Tool",
          model: ctx.capability.toLowerCase(),
          prompt: ctx.prompt,
          text: "Attach an image or generate one first.",
          errorDetails: ["Use the + button next to the input bar to attach an image."],
          createdAt: Date.now(),
        };
      }
      return runImageTransform(
        ctx.capability,
        ctx.prompt,
        inputImg,
        hub,
        ctx.onLog,
        ctx.onProgress
      );
    }
    case "TTS":
      return runTts(ctx.prompt, hub, ctx.onLog, ctx.onProgress);
    case "MUSIC_GEN":
      return runMusicGen(ctx.prompt, hub, ctx.onLog, ctx.onProgress);
    case "STT":
      if (!ctx.attachedFile || ctx.attachedFile.kind !== "audio") {
        return {
          id: makeId("err"),
          type: "error",
          capability: "STT",
          provider: "STT Router",
          model: "transcribe",
          prompt: ctx.prompt,
          text: "Attach an audio file to transcribe.",
          errorDetails: ["Use the + button next to the input bar to attach audio."],
          createdAt: Date.now(),
        };
      }
      return runStt(ctx.attachedFile.file, hub, ctx.onLog, ctx.onProgress);
    case "OCR":
      if (!ctx.attachedFile || ctx.attachedFile.kind !== "image") {
        return {
          id: makeId("err"),
          type: "error",
          capability: "OCR",
          provider: "Vision Router",
          model: "ocr",
          prompt: ctx.prompt,
          text: "Attach an image to read text or inspect.",
          errorDetails: ["Use the + button next to the input bar to attach an image."],
          createdAt: Date.now(),
        };
      }
      return runOcrVision(
        ctx.prompt,
        ctx.attachedFile.file,
        hub,
        ctx.sessionToken,
        ctx.onLog,
        ctx.onProgress
      );
    case "TRANSLATE":
      return runTranslate(ctx.prompt, hub, ctx);
    default: {
      const chatRes = await routeChatRequest(hub, {
        message: ctx.prompt,
        lang: ctx.lang,
        history: ctx.history,
        sessionToken: ctx.sessionToken,
        onLog: ctx.onLog,
      });
      return {
        id: makeId("txt"),
        type: "text",
        capability: ctx.capability,
        provider: chatRes.telemetry.label,
        model: chatRes.telemetry.model,
        prompt: ctx.prompt,
        text: chatRes.reply,
        sources: chatRes.cards,
        createdAt: Date.now(),
      };
    }
  }
}
