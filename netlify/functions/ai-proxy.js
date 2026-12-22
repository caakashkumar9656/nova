// Netlify Serverless Multimodal Proxy for N.O.V.A. Universal Capability Router
// Strict HTTPS host + path allowlist across all connected providers + safe asset fetch.

const ALLOWED_PROVIDER_HOSTS = {
  groq: "api.groq.com",
  openrouter: "openrouter.ai",
  nvidia: "integrate.api.nvidia.com",
  nvidia_image: "ai.api.nvidia.com",
  cohere: "api.cohere.ai",
  sambanova: "api.sambanova.ai",
  cloudflare: "api.cloudflare.com",
  freeai: "api.free.ai",
};

const ENV_KEY_MAP = {
  groq: "GROQ_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  nvidia: "NVIDIA_API_KEY",
  nvidia_image: "NVIDIA_API_KEY",
  cohere: "COHERE_API_KEY",
  sambanova: "SAMBANOVA_API_KEY",
  cloudflare: "CLOUDFLARE_API_TOKEN",
  freeai: "FREE_AI_API_KEY",
};

const DEFAULT_BASE_URLS = {
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  nvidia: "https://integrate.api.nvidia.com/v1",
  cohere: "https://api.cohere.ai/compatibility/v1",
  sambanova: "https://api.sambanova.ai/v1",
  freeai: "https://api.free.ai/v1",
};

const ACCOUNT_ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;
const JOB_ID_RE = /^[a-zA-Z0-9_-]{4,120}$/;
const CF_MODEL_RE = /^@cf\/[a-zA-Z0-9._/-]{3,100}$/;
const NVIDIA_IMG_MODEL_RE = /^[a-zA-Z0-9._/-]{3,100}$/;

function isSafeAssetHost(hostname) {
  const h = hostname.toLowerCase();
  return (
    h === "api.free.ai" ||
    h === "free.ai" ||
    h.endsWith(".free.ai") ||
    h.endsWith(".r2.dev") ||
    h.endsWith(".cloudflare.com") ||
    h.endsWith(".imagedelivery.net")
  );
}

function buildSafeChatUrl(provider, providedBaseUrl, accountId) {
  const allowedHost = ALLOWED_PROVIDER_HOSTS[provider];
  if (!allowedHost) throw new Error(`Unsupported provider: ${provider}`);

  let candidateBase = "";
  if (provider === "cloudflare") {
    const resolvedAccountId = (accountId || process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    if (!ACCOUNT_ID_RE.test(resolvedAccountId)) {
      throw new Error("Missing or invalid Cloudflare Account ID.");
    }
    candidateBase = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      resolvedAccountId
    )}/ai/v1`;
  } else if (typeof providedBaseUrl === "string" && providedBaseUrl.trim().length > 0) {
    candidateBase = providedBaseUrl.trim().replace(/\/+$/, "");
  } else {
    candidateBase = DEFAULT_BASE_URLS[provider];
  }

  const parsed = new URL(`${candidateBase}/chat/completions`);
  if (parsed.protocol !== "https:") throw new Error("Only HTTPS endpoints are allowed.");
  if (parsed.username || parsed.password) throw new Error("Embedded credentials are not allowed.");
  if (parsed.hostname.toLowerCase() !== allowedHost) {
    throw new Error(`Host "${parsed.hostname}" is not allowlisted for ${provider}.`);
  }
  return parsed.toString();
}

function sanitizeMessages(rawMessages) {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    throw new Error("Messages array is required.");
  }
  return rawMessages.slice(-10).map((m) => ({
    role:
      m && (m.role === "system" || m.role === "user" || m.role === "assistant")
        ? m.role
        : "user",
    content: typeof m?.content === "string" ? m.content.slice(0, 6000) : "",
  }));
}

function corsHeadersFor(origin) {
  const headers = {
    "Cache-Control": "no-store",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  return headers;
}

function jsonResponse(statusCode, body, origin) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      ...corsHeadersFor(origin),
    },
    body: JSON.stringify(body),
  };
}

function buildBinaryResponse(statusCode, contentType, arrayBuffer, origin) {
  return {
    statusCode,
    headers: {
      "Content-Type": contentType,
      ...corsHeadersFor(origin),
    },
    isBase64Encoded: true,
    body: Buffer.from(arrayBuffer).toString("base64"),
  };
}

async function handleSafeAssetFetch(rawAssetUrl, origin) {
  let parsed;
  try {
    parsed = new URL(String(rawAssetUrl || "").trim());
  } catch {
    return jsonResponse(400, { error: "Invalid asset URL." }, origin);
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    return jsonResponse(400, { error: "Only HTTPS public asset URLs are allowed." }, origin);
  }
  if (!isSafeAssetHost(parsed.hostname)) {
    return jsonResponse(403, { error: "Asset host is not allowlisted." }, origin);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const upstream = await fetch(parsed.toString(), {
      redirect: "error",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      return jsonResponse(upstream.status, { error: `Asset fetch failed (${upstream.status}).` }, origin);
    }
    const ct = (upstream.headers.get("content-type") || "").toLowerCase();
    if (!ct.startsWith("image/") && !ct.startsWith("audio/")) {
      return jsonResponse(415, { error: "Only image/* and audio/* assets are allowed." }, origin);
    }
    const buf = await upstream.arrayBuffer();
    return buildBinaryResponse(200, ct, buf, origin);
  } catch (err) {
    clearTimeout(timer);
    return jsonResponse(502, { error: `Asset proxy error: ${err?.message || "failed"}` }, origin);
  }
}

exports.handler = async function handler(event) {
  const origin = event.headers?.origin || event.headers?.Origin || "";

  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        ...corsHeadersFor(origin),
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
      body: "",
    };
  }

  // Safe GET /api/ai-proxy?asset=<encoded_url> for CORS-safe generated image/audio display
  if (event.httpMethod === "GET") {
    const assetUrl = event.queryStringParameters?.asset;
    if (!assetUrl) {
      return jsonResponse(400, { error: "Missing asset query parameter." }, origin);
    }
    return handleSafeAssetFetch(assetUrl, origin);
  }

  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." }, origin);
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return jsonResponse(400, { error: "Invalid JSON request body." }, origin);
  }

  const provider = typeof body.provider === "string" ? body.provider.trim().toLowerCase() : "";
  if (!ALLOWED_PROVIDER_HOSTS[provider]) {
    return jsonResponse(400, { error: "Invalid or unsupported AI provider." }, origin);
  }

  const envKeyName = ENV_KEY_MAP[provider];
  const resolvedApiKey =
    (typeof body.apiKey === "string" && body.apiKey.trim()) ||
    (envKeyName ? (process.env[envKeyName] || "").trim() : "");

  if (!resolvedApiKey) {
    return jsonResponse(
      401,
      { error: `No API key provided or configured in Netlify env (${envKeyName}).` },
      origin
    );
  }

  const mode = typeof body.mode === "string" ? body.mode.trim().toLowerCase() : "chat";
  const headers = {
    Authorization: `Bearer ${resolvedApiKey}`,
  };

  if (provider === "openrouter") {
    headers["HTTP-Referer"] = origin || "https://nova-assistant.netlify.app";
    headers["X-Title"] = "N.O.V.A.";
  }

  let targetUrl = "";
  let method = "POST";
  let requestBody;

  try {
    if (provider === "freeai" && mode === "status") {
      const jobId = typeof body.jobId === "string" ? body.jobId.trim() : "";
      if (!JOB_ID_RE.test(jobId)) throw new Error("Invalid Free.ai jobId.");
      targetUrl = `https://api.free.ai/v1/status/${encodeURIComponent(jobId)}/`;
      method = "GET";
    } else if (provider === "freeai" && mode === "search") {
      const query = typeof body.query === "string" ? body.query.trim().slice(0, 400) : "";
      if (!query) throw new Error("Search query is required.");
      targetUrl = "https://api.free.ai/v1/search/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify({ query });
    } else if (provider === "freeai" && mode === "image_generate") {
      targetUrl = "https://api.free.ai/v1/image/generate/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "freeai" && mode === "image_edit") {
      targetUrl = "https://api.free.ai/v1/image/edit/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "freeai" && mode === "image_enhance") {
      targetUrl = "https://api.free.ai/v1/image/enhance/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "freeai" && mode === "image_remove_bg") {
      targetUrl = "https://api.free.ai/v1/image/remove-bg/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "freeai" && mode === "tts") {
      targetUrl = "https://api.free.ai/v1/tts/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "freeai" && mode === "music_generate") {
      targetUrl = "https://api.free.ai/v1/music/generate/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "freeai" && mode === "translate") {
      targetUrl = "https://api.free.ai/v1/translate/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "freeai" && mode === "ocr") {
      targetUrl = "https://api.free.ai/v1/ocr/";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if ((provider === "groq" && mode === "audio_transcribe") || (provider === "freeai" && mode === "stt")) {
      const b64 = typeof body.fileBase64 === "string" ? body.fileBase64 : "";
      if (!b64) throw new Error("Audio fileBase64 is required.");
      const bytes = Buffer.from(b64, "base64");
      const mimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/mpeg";
      const fileName = typeof body.fileName === "string" ? body.fileName.replace(/[^\w.-]/g, "_") : "audio.mp3";
      const form = new FormData();
      form.append("file", new Blob([bytes], { type: mimeType }), fileName);
      if (provider === "groq") {
        form.append("model", "whisper-large-v3-turbo");
        targetUrl = "https://api.groq.com/openai/v1/audio/transcriptions";
      } else {
        targetUrl = "https://api.free.ai/v1/stt/transcribe/";
      }
      requestBody = form;
    } else if (provider === "groq" && mode === "audio_speech") {
      targetUrl = "https://api.groq.com/openai/v1/audio/speech";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "openrouter" && mode === "images") {
      targetUrl = "https://openrouter.ai/api/v1/images";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "openrouter" && mode === "audio_speech") {
      targetUrl = "https://openrouter.ai/api/v1/audio/speech";
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "cloudflare" && mode === "cf_run") {
      const resolvedAccountId = (body.accountId || process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
      const model = typeof body.model === "string" ? body.model.trim() : "";
      if (!ACCOUNT_ID_RE.test(resolvedAccountId)) throw new Error("Invalid Cloudflare Account ID.");
      if (!CF_MODEL_RE.test(model)) throw new Error("Invalid Cloudflare @cf/* model ID.");
      targetUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        resolvedAccountId
      )}/ai/run/${model}`;
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else if (provider === "nvidia_image" && mode === "nvidia_image") {
      const model = typeof body.model === "string" ? body.model.trim() : "";
      if (!NVIDIA_IMG_MODEL_RE.test(model) || model.includes("..")) {
        throw new Error("Invalid NVIDIA image model path.");
      }
      targetUrl = `https://ai.api.nvidia.com/v1/genai/${model}`;
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body.payload || {});
    } else {
      // Standard clean OpenAI-compatible chat completion
      const model = typeof body.model === "string" ? body.model.trim().slice(0, 120) : "";
      if (!model) throw new Error("Model ID is required.");
      targetUrl = buildSafeChatUrl(provider, body.baseUrl, body.accountId);
      const messages = sanitizeMessages(body.messages);
      const requestedLimit = Number.isFinite(body.max_completion_tokens)
        ? body.max_completion_tokens
        : body.max_tokens;
      const maxTokens = Number.isFinite(requestedLimit)
        ? Math.max(64, Math.min(4096, Math.round(requestedLimit)))
        : 2048;

      const payload = {
        model,
        messages,
        temperature:
          typeof body.temperature === "number" && body.temperature > 0
            ? Math.min(1.5, body.temperature)
            : 0.6,
      };

      if (provider === "groq") {
        payload.max_completion_tokens = maxTokens;
        if (
          /^openai\/gpt-oss-(120b|20b)\b/i.test(model) &&
          (body.reasoning_effort === "low" ||
            body.reasoning_effort === "medium" ||
            body.reasoning_effort === "high")
        ) {
          payload.reasoning_effort = body.reasoning_effort;
        }
      } else if (provider === "cohere") {
        payload.max_tokens = maxTokens;
        if (body.reasoning_effort === "none" || body.reasoning_effort === "high") {
          payload.reasoning_effort = body.reasoning_effort;
        }
      } else {
        payload.max_tokens = maxTokens;
      }

      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(payload);
    }
  } catch (err) {
    return jsonResponse(400, { error: err.message || "Invalid request parameters." }, origin);
  }

  const controller = new AbortController();
  const timeoutMs = mode === "chat" || mode === "status" ? 12000 : 28000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: method === "GET" ? undefined : requestBody,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const contentType = (upstream.headers.get("content-type") || "").toLowerCase();

    // Forward binary image/* or audio/* responses untouched
    if (contentType.startsWith("image/") || contentType.startsWith("audio/")) {
      const buf = await upstream.arrayBuffer();
      return buildBinaryResponse(upstream.status, contentType, buf, origin);
    }

    const text = await upstream.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: { message: text.slice(0, 240) } };
    }
    return jsonResponse(upstream.status, parsed, origin);
  } catch (err) {
    clearTimeout(timeout);
    if (err?.name === "AbortError") {
      return jsonResponse(504, { error: "Upstream provider timed out." }, origin);
    }
    return jsonResponse(
      502,
      { error: `Proxy network error: ${err?.message || "Failed to reach provider."}` },
      origin
    );
  }
};
