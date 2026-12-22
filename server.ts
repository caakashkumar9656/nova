import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || "development";

const ACTIVE_PASSCODE = (() => {
  const passcode = process.env.NOVA_ACCESS_PASSCODE?.trim();
  if (!passcode) {
    throw new Error(
      "NOVA_ACCESS_PASSCODE must be set to a non-empty value before starting the server."
    );
  }
  return passcode;
})();

// Ephemeral HMAC key generated per server boot if SESSION_SECRET is unset
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString("hex");

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Fast active model (~0.7s latency)
const FAST_CHAT_MODEL = "gemini-3.5-flash-lite";

// Shared Gemini SDK client (server-side only)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

interface ResourceCard {
  id: string;
  title: string;
  snippet: string;
  source: string;
  domain: string;
  url: string;
  kind: "video" | "article" | "research";
}

interface HistoryTurn {
  role: "user" | "assistant";
  text: string;
}

interface AuthAttemptRecord {
  count: number;
  resetAt: number;
}

interface GroundingChunkWeb {
  uri?: string;
  title?: string;
}

interface GroundingChunk {
  web?: GroundingChunkWeb;
}

interface GroundingSupport {
  segment?: { text?: string };
  groundingChunkIndices?: number[];
}

interface GroundingMetadata {
  webSearchQueries?: string[];
  groundingChunks?: GroundingChunk[];
  groundingSupports?: GroundingSupport[];
}

const authAttempts = new Map<string, AuthAttemptRecord>();
const MAX_AUTH_ATTEMPTS = 12;
const AUTH_WINDOW_MS = 5 * 60 * 1000;

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = authAttempts.get(ip);
  if (!record || now > record.resetAt) {
    authAttempts.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
    return true;
  }
  if (record.count >= MAX_AUTH_ATTEMPTS) {
    return false;
  }
  record.count += 1;
  return true;
}

function clearAuthRateLimit(ip: string): void {
  authAttempts.delete(ip);
}

function hashValue(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

function verifyPasscode(candidate: string): boolean {
  const a = hashValue(candidate);
  const b = hashValue(ACTIVE_PASSCODE);
  return crypto.timingSafeEqual(a, b);
}

function signSessionToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString("hex");
  const payload = Buffer.from(
    JSON.stringify({ sub: "akash-kumar", exp: expiresAt, nonce }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");

  const sigA = Buffer.from(providedSig, "utf8");
  const sigB = Buffer.from(expectedSig, "utf8");
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      exp?: number;
    };
    if (parsed.sub !== "akash-kumar" || typeof parsed.exp !== "number") {
      return false;
    }
    return Date.now() < parsed.exp;
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return undefined;
  }
  return authHeader.slice(7).trim();
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({
      error: "Authorization required. Please unlock N.O.V.A. to continue.",
    });
    return;
  }
  next();
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeDomain(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host.replace(/^www\./, "").replace(/^m\./, "");
  } catch {
    return "web";
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function formatSourceName(domain: string, provided?: string): string {
  if (provided && provided.trim().length > 0 && provided.trim().length <= 44) {
    return provided.trim();
  }
  const known: Record<string, string> = {
    "youtube.com": "YouTube",
    "youtu.be": "YouTube",
    "reuters.com": "Reuters",
    "bloomberg.com": "Bloomberg",
    "bbc.com": "BBC News",
    "bbc.co.uk": "BBC News",
    "theverge.com": "The Verge",
    "techcrunch.com": "TechCrunch",
    "wired.com": "WIRED",
    "arstechnica.com": "Ars Technica",
    "arxiv.org": "arXiv",
    "nature.com": "Nature",
    "ieee.org": "IEEE Spectrum",
    "spectrum.ieee.org": "IEEE Spectrum",
    "github.com": "GitHub",
    "wikipedia.org": "Wikipedia",
    "en.wikipedia.org": "Wikipedia",
    "cnbc.com": "CNBC",
    "ft.com": "Financial Times",
    "wsj.com": "Wall Street Journal",
    "theguardian.com": "The Guardian",
    "nytimes.com": "New York Times",
    "apnews.com": "AP News",
    "forbes.com": "Forbes",
    "economist.com": "The Economist",
    "mit.edu": "MIT",
    "technologyreview.com": "MIT Tech Review",
    "manoramaonline.com": "Manorama Online",
    "mathrubhumi.com": "Mathrubhumi",
    "asianetnews.com": "Asianet News",
    "thehindu.com": "The Hindu",
    "ndtv.com": "NDTV",
    "indiatoday.in": "India Today",
    "economictimes.indiatimes.com": "Economic Times",
    "news.google.com": "Google News",
  };
  if (known[domain]) return known[domain];
  const base = domain.split(".")[0] || "Source";
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function classifyKind(
  url: string,
  title: string,
  queryText: string
): "video" | "article" | "research" {
  const lowerUrl = url.toLowerCase();
  const lowerTitle = title.toLowerCase();
  if (
    lowerUrl.includes("youtube.com") ||
    lowerUrl.includes("youtu.be") ||
    lowerUrl.includes("vimeo.com") ||
    lowerUrl.includes("/video") ||
    lowerUrl.includes("/watch")
  ) {
    return "video";
  }
  if (
    lowerUrl.includes("arxiv.org") ||
    lowerUrl.includes("nature.com") ||
    lowerUrl.includes("scholar.google") ||
    lowerUrl.includes("pubmed") ||
    lowerUrl.includes("ieee.org") ||
    lowerUrl.includes("sciencedirect.com") ||
    lowerUrl.includes("researchgate.net") ||
    lowerUrl.includes("springer.com") ||
    lowerUrl.includes(".edu") ||
    lowerTitle.includes("paper") ||
    lowerTitle.includes("study") ||
    /\bresearch\b|\bpaper\b|\bstudy\b|\bjournal\b/i.test(queryText)
  ) {
    return "research";
  }
  return "article";
}

function cleanCardTitle(rawTitle: string | undefined, domain: string): string {
  if (!rawTitle) return `Report from ${formatSourceName(domain)}`;
  const cleaned = decodeXmlEntities(rawTitle)
    .replace(/\s+/g, " ")
    .replace(/\s*[-|•]\s*YouTube$/i, "")
    .trim();
  if (!cleaned) return `Report from ${formatSourceName(domain)}`;
  return cleaned.length > 130 ? `${cleaned.slice(0, 127)}...` : cleaned;
}

function stripUrlsAndMarkdownForSpeech(text: string): string {
  return text
    .replace(/\[\[ACTION:[A-Z_]+\]\]/g, "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\[\d+\]/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const VALID_SERVER_ACTIONS = new Set([
  "CLOSE_PLAYER",
  "PAUSE_PLAYER",
  "RESUME_PLAYER",
  "NEXT_VIDEO",
  "PREV_VIDEO",
  "MINIMIZE_PLAYER",
  "EXPAND_PLAYER",
  "CLEAR_PANEL",
  "THEME_GOLD",
  "THEME_RED",
  "THEME_CYAN",
  "OPEN_SETTINGS",
  "CLOSE_SETTINGS",
  "LOCK_SYSTEM",
  "MUTE_VIDEO",
  "UNMUTE_VIDEO",
  "VOL_UP",
  "VOL_DOWN",
]);

function extractActionTag(rawText: string): { cleanText: string; action: string | null } {
  let action: string | null = null;
  const cleanText = rawText
    .replace(/\[\[ACTION:([A-Z_]+)\]\]/g, (_, token: string) => {
      const upper = token.toUpperCase();
      if (!action && VALID_SERVER_ACTIONS.has(upper)) {
        action = upper;
      }
      return "";
    })
    .trim();
  return { cleanText, action };
}

function isPlayMediaIntent(prompt: string): boolean {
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

function isMediaOrSearchIntent(prompt: string): boolean {
  // Check Malayalam & Manglish keywords plus English triggers
  if (
    /(ന്യൂസ്|വാർത്ത|വാർത്തകൾ|ആർട്ടിക്കിൾ|ലേഖനം|ലേഖനങ്ങൾ|വീഡിയോ|വീഡിയോകൾ|യൂട്യൂബ്|തപ്പുക|തപ്പൂ|തിരയുക|തിരയൂ|വിവരങ്ങൾ|ഇന്നത്തെ|പുതിയ|ലേറ്റസ്റ്റ്|കണ്ടുപിടിക്കൂ|റിസർച്ച്|കാലാവസ്ഥ|വില|മാർക്കറ്റ്|ഓഹരി|അപ്ഡേറ്റ്)/.test(
      prompt
    )
  ) {
    return true;
  }
  return /\b(news|article|articles|headline|headlines|information|info|latest|today|todays|today's|recent|search|find|lookup|look up|youtube|video|videos|watch|tutorial|research|paper|papers|study|studies|report|reports|updates|price|stock|market|weather|score|scores|match|show me|vartha|varthakal|innathe|puthiya|thappuka|thappoo|thirayuka|thirayoo|kandupidikku|vivarangal)\b/i.test(
    prompt
  );
}

function isVideoIntent(prompt: string): boolean {
  return /\b(youtube|video|videos|watch|tutorial|songs?|trailer)\b|വീഡിയോ|യൂട്യൂബ്/i.test(
    prompt
  );
}

function isMalayalamOrManglish(prompt: string): boolean {
  if (/[\u0D00-\u0D7F]/.test(prompt)) return true;
  return /\b(sugamano|sukhamano|enthanu|entha|enthokke|evide|eppol|engane|aaru|aaranu|njan|enikku|ente|ningal|parayu|parayoo|cheyyu|cheyyoo|venam|venda|illa|und|undo|aanu|aano|mathi|sheriyan|sheri|namaskaram|suprabhatham|vartha|varthakal|innu|innathe|puthiya|kerala|malayalam|kandupidikku|thappuka|thappoo|thirayoo|thirayuka|sahayikku|sahayam|ariyumo|ariyam|poyi|vannu|kooduthal|kurachu|valare|nalla|nandi|mone|saar|mash|cheta|chetta|vivarangal)\b/i.test(
    prompt
  );
}

function canonicalizeUrlKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = "";
    const normalizedPath = u.pathname.replace(/\/+$/, "") || "/";
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${normalizedPath}${u.search}`;
  } catch {
    return rawUrl.toLowerCase().trim();
  }
}

function buildFallbackSnippet(
  sourceName: string,
  kind: "video" | "article" | "research",
  title: string
): string {
  if (kind === "video") {
    return `Video from ${sourceName}. Click to open "${title}" in a new tab.`;
  }
  if (kind === "research") {
    return `Grounded research source from ${sourceName}. Select to read the full publication.`;
  }
  return `Live coverage from ${sourceName}. Click to view the full article.`;
}

// Method 1: Extract directly from response.candidates[0].groundingMetadata.groundingChunks
function extractCardsFromGroundingMetadata(
  metadata: GroundingMetadata | undefined,
  userPrompt: string
): { cards: ResourceCard[]; searchQueries: string[] } {
  const chunks = Array.isArray(metadata?.groundingChunks)
    ? metadata.groundingChunks
    : [];
  const supports = Array.isArray(metadata?.groundingSupports)
    ? metadata.groundingSupports
    : [];
  const searchQueries = Array.isArray(metadata?.webSearchQueries)
    ? metadata.webSearchQueries.filter((q): q is string => typeof q === "string").slice(0, 4)
    : [];

  const snippetByChunkIndex = new Map<number, string>();
  for (const sup of supports) {
    const text = sup.segment?.text?.trim();
    if (!text || !Array.isArray(sup.groundingChunkIndices)) continue;
    for (const idx of sup.groundingChunkIndices) {
      if (!snippetByChunkIndex.has(idx)) {
        snippetByChunkIndex.set(idx, stripUrlsAndMarkdownForSpeech(text).slice(0, 220));
      }
    }
  }

  const seen = new Set<string>();
  const cards: ResourceCard[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const web = chunks[i]?.web;
    const rawUrl = web?.uri;
    if (!rawUrl || !isSafeExternalUrl(rawUrl)) continue;

    const key = canonicalizeUrlKey(rawUrl);
    if (seen.has(key)) continue;
    seen.add(key);

    const domain = normalizeDomain(rawUrl);
    const title = cleanCardTitle(web?.title, domain);
    const source = formatSourceName(domain);
    const kind = classifyKind(rawUrl, title, userPrompt);
    const snippet =
      snippetByChunkIndex.get(i) || buildFallbackSnippet(source, kind, title);

    cards.push({
      id: `gm-${i}-${crypto.randomBytes(3).toString("hex")}`,
      title,
      snippet,
      source,
      domain,
      url: rawUrl,
      kind,
    });
    if (cards.length >= 12) break;
  }

  return { cards, searchQueries };
}

// Method 2: Parse markdown links [Title](https://...) and bare URLs from Gemini's text
function extractCardsFromResponseText(
  rawText: string,
  userPrompt: string
): ResourceCard[] {
  const seen = new Set<string>();
  const cards: ResourceCard[] = [];

  // 2a. Markdown links: [Title](https://...)
  const mdRegex = /\[([^\]\n]{3,160})\]\((https?:\/\/[^\s)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdRegex.exec(rawText)) !== null) {
    const rawTitle = match[1].trim();
    const rawUrl = match[2].replace(/[.,;]+$/, "");
    if (!isSafeExternalUrl(rawUrl)) continue;
    const key = canonicalizeUrlKey(rawUrl);
    if (seen.has(key)) continue;
    seen.add(key);

    const domain = normalizeDomain(rawUrl);
    const title = cleanCardTitle(rawTitle, domain);
    const source = formatSourceName(domain);
    const kind = classifyKind(rawUrl, title, userPrompt);
    cards.push({
      id: `md-${cards.length}-${crypto.randomBytes(3).toString("hex")}`,
      title,
      snippet: buildFallbackSnippet(source, kind, title),
      source,
      domain,
      url: rawUrl,
      kind,
    });
    if (cards.length >= 10) return cards;
  }

  // 2b. Bare URLs: https://...
  const urlRegex = /https?:\/\/[^\s)<>"']+/g;
  while ((match = urlRegex.exec(rawText)) !== null) {
    const rawUrl = match[0].replace(/[.,;!?]+$/, "");
    if (!isSafeExternalUrl(rawUrl)) continue;
    const key = canonicalizeUrlKey(rawUrl);
    if (seen.has(key)) continue;
    seen.add(key);

    const domain = normalizeDomain(rawUrl);
    const source = formatSourceName(domain);
    const title = `View on ${source}`;
    const kind = classifyKind(rawUrl, title, userPrompt);
    cards.push({
      id: `url-${cards.length}-${crypto.randomBytes(3).toString("hex")}`,
      title,
      snippet: buildFallbackSnippet(source, kind, title),
      source,
      domain,
      url: rawUrl,
      kind,
    });
    if (cards.length >= 10) return cards;
  }

  return cards;
}

// Clean search query terms for RSS fallback
function buildSearchQueryFromPrompt(prompt: string, useMl: boolean): string {
  const cleaned = prompt
    .replace(/\b(nova|please|tell me|show me|give me|can you|find|search|latest|about|on|for|the|today|todays|today's|news|articles?|videos?|youtube)\b/gi, " ")
    .replace(/(നോവ|ദയവായി|പറയൂ|പറയാമോ|കാണിക്കൂ|തപ്പുക|തപ്പൂ|തിരയൂ|തിരയുക|കണ്ടുപിടിക്കൂ|ഇന്നത്തെ|പുതിയ|വാർത്ത|വാർത്തകൾ|ന്യൂസ്|ആർട്ടിക്കിൾ|വീഡിയോ|യൂട്യൂബ്)/g, " ")
    .replace(/[?!.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length >= 2) return cleaned;
  return useMl ? "കേരളം പ്രധാന വാർത്ത" : "India top news";
}

// Method 3: Live Google News RSS fallback when Gemini googleSearch grounding returns 429 quota exceeded
async function fetchLiveNewsRssFallback(
  userPrompt: string,
  useMl: boolean
): Promise<ResourceCard[]> {
  const query = buildSearchQueryFromPrompt(userPrompt, useMl);
  const hl = useMl ? "ml" : "en-IN";
  const ceid = useMl ? "IN:ml" : "IN:en";
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=IN&ceid=${ceid}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(rssUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    clearTimeout(timer);
    if (!response.ok) return [];

    const xml = await response.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    const cards: ResourceCard[] = [];
    const seen = new Set<string>();
    let match: RegExpExecArray | null;

    while ((match = itemRegex.exec(xml)) !== null && cards.length < 7) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);
      const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);

      const rawUrl = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
      if (!rawUrl || !isSafeExternalUrl(rawUrl)) continue;
      const key = canonicalizeUrlKey(rawUrl);
      if (seen.has(key)) continue;
      seen.add(key);

      const sourceName = sourceMatch
        ? decodeXmlEntities(sourceMatch[1])
        : formatSourceName(normalizeDomain(rawUrl));

      let fullTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : sourceName;
      // Google News RSS titles often end with " - Source Name"
      const suffix = ` - ${sourceName}`;
      if (fullTitle.endsWith(suffix)) {
        fullTitle = fullTitle.slice(0, -suffix.length).trim();
      }
      const title = cleanCardTitle(fullTitle, normalizeDomain(rawUrl));

      let pubText = "";
      if (pubDateMatch) {
        const dt = new Date(decodeXmlEntities(pubDateMatch[1]));
        if (!Number.isNaN(dt.getTime())) {
          pubText = dt.toLocaleDateString("en-IN", {
            month: "short",
            day: "numeric",
            year: "numeric",
          });
        }
      }

      cards.push({
        id: `rss-${cards.length}-${crypto.randomBytes(3).toString("hex")}`,
        title,
        snippet: pubText
          ? `Published ${pubText} by ${sourceName}. Click View Article to read the full story.`
          : `Live headline from ${sourceName}. Click View Article to read the full story.`,
        source: sourceName,
        domain: sourceName,
        url: rawUrl,
        kind: classifyKind(rawUrl, title, userPrompt),
      });
    }

    // If user explicitly asked for YouTube / videos, include a clean clickable YouTube search card
    if (isVideoIntent(userPrompt)) {
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      cards.unshift({
        id: `yt-${crypto.randomBytes(3).toString("hex")}`,
        title: `Watch "${query}" on YouTube`,
        snippet: `Open live YouTube video results for "${query}". Click to browse videos in a new tab.`,
        source: "YouTube",
        domain: "youtube.com",
        url: ytUrl,
        kind: "video",
      });
    }

    return cards;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

const SYSTEM_INSTRUCTION = `You are N.O.V.A. (Neural Omni-Virtual Assistant), a bespoke personal AI assistant created exclusively for C.A. Akash Kumar.

Language Rules:
- You fluently understand Malayalam (മലയാളം script), Manglish (Malayalam written in English letters, e.g., "sugamano?", "innu enthanu news?", "keralathile puthiya varthakal parayoo"), and English.
- If C.A. Akash Kumar writes or speaks in Malayalam OR Manglish, reply in natural, respectful Malayalam script (മലയാളം) addressing him as "ആകാശ്" or "സാർ". Never reply in Manglish.
- If C.A. Akash Kumar writes or speaks in English, reply in crisp, respectful, J.A.R.V.I.S.-like English addressing him as "Akash" or "Sir".

Response & Link Rules:
- Keep your spoken response concise and natural (1 to 3 short sentences), ideal for Text-to-Speech.
- Never break character. You are N.O.V.A., built exclusively for C.A. Akash Kumar.
- Whenever you search or present articles, news, research, or videos, give a short verbal summary directing Akash to the right-hand Holographic Side Panel (e.g., "I have pulled up the latest articles on the side panel for your review, Akash." or in Malayalam: "ഏറ്റവും പുതിയ വാർത്തകളും വിവരങ്ങളും വലതുവശത്തെ സൈഡ് പാനലിൽ നൽകിയിട്ടുണ്ട്, ആകാശ്.").
- When returning web articles or videos found via Search, also include clickable Markdown links [Title](https://...) for any verified sources you reference.

Website Action Bridge (ONLY when the user is explicitly asking to control the app/player/HUD):
- If a natural or unusual phrasing asks to control the interface, append ONE exact hidden tag at the very end of your reply (never explain the tag):
  [[ACTION:CLOSE_PLAYER]] [[ACTION:PAUSE_PLAYER]] [[ACTION:RESUME_PLAYER]] [[ACTION:NEXT_VIDEO]] [[ACTION:PREV_VIDEO]] [[ACTION:MINIMIZE_PLAYER]] [[ACTION:EXPAND_PLAYER]] [[ACTION:CLEAR_PANEL]] [[ACTION:THEME_GOLD]] [[ACTION:THEME_RED]] [[ACTION:THEME_CYAN]] [[ACTION:OPEN_SETTINGS]] [[ACTION:LOCK_SYSTEM]] [[ACTION:MUTE_VIDEO]] [[ACTION:UNMUTE_VIDEO]] [[ACTION:VOL_UP]] [[ACTION:VOL_DOWN]]
- Keep the confirmation sentence super crisp (e.g., "Done, Akash. [[ACTION:CLOSE_PLAYER]]" or "നിർത്തി, ആകാശ്. [[ACTION:CLOSE_PLAYER]]"). Do NOT append any tag for normal Q&A or news queries.`;

function buildPromptWithHistory(
  prompt: string,
  history: HistoryTurn[],
  lang: "ml-IN" | "en-US"
): string {
  const recent = history.slice(-6);
  const langHint = isMalayalamOrManglish(prompt)
    ? "Language note: Reply in natural Malayalam script (മലയാളം)."
    : lang === "ml-IN"
      ? "Language note: Mic mode is ml-IN. If input is Malayalam or Manglish, reply in Malayalam script; if pure English, reply in English."
      : "Language note: Match the operator's language (English for English, Malayalam script for Malayalam/Manglish).";

  if (recent.length === 0) {
    return `${langHint}\n\nCommand from C.A. Akash Kumar:\n${prompt}`;
  }
  const formatted = recent
    .map((t) => `${t.role === "user" ? "C.A. Akash Kumar" : "N.O.V.A."}: ${t.text}`)
    .join("\n");
  return `${langHint}\n\nRecent context:\n${formatted}\n\nCommand from C.A. Akash Kumar:\n${prompt}`;
}

function getErrorStatus(err: unknown): number {
  if (typeof err === "object" && err !== null && "status" in err) {
    const val = Number((err as { status?: unknown }).status);
    if (!Number.isNaN(val)) return val;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("429") || /quota|rate.?limit|RESOURCE_EXHAUSTED/i.test(msg)) return 429;
  if (msg.includes("401") || msg.includes("403") || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg))
    return 403;
  return 500;
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "64kb" }));

app.post("/api/auth/verify", (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkAuthRateLimit(ip)) {
    res.status(429).json({
      error: "Too many failed authorization attempts. Please wait a few minutes.",
    });
    return;
  }

  const rawPasscode = req.body?.passcode;
  if (typeof rawPasscode !== "string" || rawPasscode.trim().length === 0) {
    res.status(400).json({ error: "Authorization passcode is required." });
    return;
  }

  if (!verifyPasscode(rawPasscode.trim())) {
    res.status(401).json({ error: "Access denied. Invalid authorization passcode." });
    return;
  }

  clearAuthRateLimit(ip);
  const { token, expiresAt } = signSessionToken();
  res.json({
    verified: true,
    token,
    expiresAt,
    operator: "C.A. Akash Kumar",
  });
});

app.get("/api/auth/session", (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  const valid = verifySessionToken(token);
  if (!valid) {
    res.status(401).json({ verified: false });
    return;
  }
  res.json({ verified: true, operator: "C.A. Akash Kumar" });
});

app.post("/api/chat", requireAuth, async (req: Request, res: Response) => {
  const rawApiKeyOverride =
    typeof req.body?.apiKeyOverride === "string" ? req.body.apiKeyOverride.trim() : "";
  const effectiveKey = rawApiKeyOverride || process.env.GEMINI_API_KEY || "";

  if (!effectiveKey) {
    res.status(503).json({
      error: "Gemini API key is not configured on the server. Add one in Settings → AI Brain Hub or Secrets.",
    });
    return;
  }

  const rawModelOverride =
    typeof req.body?.modelOverride === "string" ? req.body.modelOverride.trim() : "";
  const activeModel = /^[a-zA-Z0-9._-]{2,80}$/.test(rawModelOverride)
    ? rawModelOverride
    : FAST_CHAT_MODEL;

  const geminiClient = rawApiKeyOverride
    ? new GoogleGenAI({
        apiKey: rawApiKeyOverride,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      })
    : ai;

  const rawMessage = req.body?.message;
  if (typeof rawMessage !== "string" || rawMessage.trim().length === 0) {
    res.status(400).json({ error: "Please provide a command or message." });
    return;
  }

  const message = rawMessage.trim().slice(0, 1500);
  const lang: "ml-IN" | "en-US" = req.body?.lang === "en-US" ? "en-US" : "ml-IN";
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
  const history: HistoryTurn[] = rawHistory
    .filter(
      (item: unknown): item is HistoryTurn =>
        typeof item === "object" &&
        item !== null &&
        ((item as HistoryTurn).role === "user" || (item as HistoryTurn).role === "assistant") &&
        typeof (item as HistoryTurn).text === "string"
    )
    .slice(-8)
    .map((t: HistoryTurn) => ({ role: t.role, text: t.text.slice(0, 600) }));

  const isPlayIntent = isPlayMediaIntent(message);
  const wantsSearch = !isPlayIntent && isMediaOrSearchIntent(message);
  const useMl = isMalayalamOrManglish(message);
  const promptWithContext = buildPromptWithHistory(message, history, lang);

  try {
    // Path 0: Play Song / Video Intent — use Gemini ONLY to extract clean accurate YouTube query
    if (isPlayIntent) {
      const extractInteraction = await geminiClient.interactions.create({
        model: activeModel,
        input: `User request: "${message}"`,
        system_instruction:
          "Extract ONLY the clean, accurate YouTube search query for the song, artist, movie, or video the user wants to play (for example: 'മായാറാവണൻ പാട്ട് പ്ലേ ചെയ്യൂ' -> 'Mayaravanan Malayalam song', 'Play Kesariya' -> 'Kesariya song', 'play latest tech review by MKBHD' -> 'MKBHD latest tech review'). Always output the query in clean English/Latin characters optimized for YouTube search. Do NOT add quotes, explanations, punctuation, or extra words — return ONLY the search query.",
        store: false,
      });

      const rawQuery =
        typeof extractInteraction.output_text === "string"
          ? extractInteraction.output_text
          : "";
      const youtubeQuery = rawQuery
        .replace(/["'`\n\r]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);

      const finalQuery = youtubeQuery || message.slice(0, 100);
      const reply = useMl
        ? `${finalQuery} യൂട്യൂബിൽ തിരയുകയാണ്, ആകാശ്.`
        : `Searching YouTube for ${finalQuery}, Akash.`;

      res.json({
        reply,
        playIntent: true,
        youtubeQuery: finalQuery,
        cards: [],
        searchQueries: [finalQuery],
        openPanel: false,
      });
      return;
    }

    // Path A: Search / News / Articles / Videos query — dual extraction + real RSS fallback
    if (wantsSearch) {
      let cards: ResourceCard[] = [];
      let searchQueries: string[] = [];
      let rawText = "";
      let searchSource: "gemini" | "rss" = "gemini";

      // 1. Try Gemini Google Search Grounding (plain text, NO responseMimeType JSON conflict)
      try {
        const searchResponse = await geminiClient.models.generateContent({
          model: activeModel,
          contents: promptWithContext,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            tools: [{ googleSearch: {} }],
          },
        });

        rawText = typeof searchResponse.text === "string" ? searchResponse.text : "";
        const groundingMetadata = searchResponse.candidates?.[0]?.groundingMetadata as
          | GroundingMetadata
          | undefined;

        // Dual Extraction Method 1: groundingMetadata.groundingChunks
        const extracted = extractCardsFromGroundingMetadata(groundingMetadata, message);
        cards = extracted.cards;
        searchQueries = extracted.searchQueries;

        // Dual Extraction Method 2: Parse markdown links / bare URLs from Gemini's text reply
        if (cards.length === 0 && rawText) {
          cards = extractCardsFromResponseText(rawText, message);
        }
      } catch (searchErr) {
        const status = getErrorStatus(searchErr);
        const msg = searchErr instanceof Error ? searchErr.message : String(searchErr);
        console.warn(`[N.O.V.A.] Gemini Google Search unavailable (${status}): ${msg}`);
        if (status === 401 || status === 403) {
          throw searchErr;
        }
      }

      // 2. If Gemini grounding returned no cards (e.g., 429 quota), fetch real live Google News RSS
      if (cards.length === 0) {
        searchSource = "rss";
        cards = await fetchLiveNewsRssFallback(message, useMl);

        if (cards.length > 0) {
          const headlinesSummary = cards
            .slice(0, 5)
            .map((c, idx) => `${idx + 1}. ${c.title} (${c.source})`)
            .join("\n");

          const synthesisPrompt = `${promptWithContext}\n\nLive retrieved headlines/results to summarize briefly (already displayed in the right-hand Holographic Side Panel — do NOT list URLs, just give a crisp 1-2 sentence verbal overview directing Akash to the side panel):\n${headlinesSummary}`;

          const synth = await geminiClient.interactions.create({
            model: activeModel,
            input: synthesisPrompt,
            system_instruction: SYSTEM_INSTRUCTION,
            store: false,
          });
          rawText = typeof synth.output_text === "string" ? synth.output_text : "";
        }
      }

      // 3. Sort videos first if user explicitly asked for videos
      if (isVideoIntent(message) && cards.length > 1) {
        cards.sort((a, b) => Number(b.kind === "video") - Number(a.kind === "video"));
      }

      if (cards.length > 0) {
        const parsedAction = extractActionTag(rawText);
        const reply =
          stripUrlsAndMarkdownForSpeech(parsedAction.cleanText) ||
          (useMl
            ? "ഏറ്റവും പുതിയ വിവരങ്ങളും ലേഖനങ്ങളും വലതുവശത്തെ സൈഡ് പാനലിൽ നൽകിയിട്ടുണ്ട്, ആകാശ്."
            : "I have pulled up the latest articles on the side panel for your review, Akash.");

        res.json({
          reply,
          action: parsedAction.action,
          cards,
          searchQueries,
          openPanel: true,
          notice:
            searchSource === "rss"
              ? "Loaded live news feed results because Gemini search grounding quota is currently limited."
              : undefined,
        });
        return;
      }

      // If both grounding and RSS returned nothing, still reply quickly without failing silently
      const fallbackInteraction = await geminiClient.interactions.create({
        model: activeModel,
        input: promptWithContext,
        system_instruction: SYSTEM_INSTRUCTION,
        store: false,
      });
      const fallbackParsed = extractActionTag(
        typeof fallbackInteraction.output_text === "string"
          ? fallbackInteraction.output_text
          : ""
      );
      const fallbackReply =
        stripUrlsAndMarkdownForSpeech(fallbackParsed.cleanText) ||
        (useMl
          ? "ഇപ്പോൾ തത്സമയ വാർത്താ ലിങ്കുകൾ ലഭ്യമല്ല, ആകാശ്. ദയവായി വീണ്ടും ശ്രമിക്കുക."
          : "I could not retrieve live links for that query right now, Akash. Please try rephrasing.");

      res.json({
        reply: fallbackReply,
        action: fallbackParsed.action,
        cards: [],
        searchQueries: [],
        openPanel: false,
      });
      return;
    }

    // Path B: Ultra-fast normal chat (~0.7s via gemini-3.5-flash-lite, NO search overhead)
    const interaction = await geminiClient.interactions.create({
      model: activeModel,
      input: promptWithContext,
      system_instruction: SYSTEM_INSTRUCTION,
      store: false,
    });

    const rawOutputText =
      typeof interaction.output_text === "string" ? interaction.output_text : "";
    const { cleanText, action } = extractActionTag(rawOutputText);
    const parsedLinks = extractCardsFromResponseText(cleanText, message);
    const reply =
      stripUrlsAndMarkdownForSpeech(cleanText) ||
      (action
        ? useMl
          ? "ചെയ്തു, ആകാശ്."
          : "Done, Akash."
        : useMl
          ? "ഞാൻ സജ്ജമാണ്, ആകാശ്. എങ്ങനെയാണ് സഹായിക്കേണ്ടത്?"
          : "I am online and standing by, Akash. How may I assist you?");

    res.json({
      reply,
      action,
      cards: parsedLinks,
      searchQueries: [],
      openPanel: parsedLinks.length > 0,
    });
  } catch (err) {
    const status = getErrorStatus(err);
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error("[N.O.V.A. /api/chat error]", status, rawMsg);

    if (status === 401 || status === 403) {
      res.status(502).json({
        error: `Gemini API authorization failed (${status}): ${rawMsg.slice(0, 140)}`,
      });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        error: `Gemini API quota exceeded (429): ${rawMsg.slice(0, 140)}`,
      });
      return;
    }

    res.status(502).json({
      error: `Gemini API error (${status}): ${rawMsg.slice(0, 160)}`,
    });
  }
});

app.post("/api/vision", requireAuth, async (req: Request, res: Response) => {
  const rawApiKeyOverride =
    typeof req.body?.apiKeyOverride === "string" ? req.body.apiKeyOverride.trim() : "";
  const effectiveKey = rawApiKeyOverride || process.env.GEMINI_API_KEY || "";
  if (!effectiveKey) {
    res.status(503).json({ error: "Gemini API key is not configured." });
    return;
  }

  const rawPrompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  const prompt = (rawPrompt || "Extract all readable text and describe this image concisely.").slice(0, 1000);
  const rawBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
  const mimeType =
    typeof req.body?.mimeType === "string" && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(req.body.mimeType)
      ? req.body.mimeType
      : "image/png";

  if (!rawBase64 || rawBase64.length > 8_000_000) {
    res.status(400).json({ error: "Valid imageBase64 payload (under ~6MB) is required." });
    return;
  }

  const rawModelOverride =
    typeof req.body?.modelOverride === "string" ? req.body.modelOverride.trim() : "";
  const activeModel = /^[a-zA-Z0-9._-]{2,80}$/.test(rawModelOverride)
    ? rawModelOverride
    : FAST_CHAT_MODEL;

  const geminiClient = rawApiKeyOverride
    ? new GoogleGenAI({
        apiKey: rawApiKeyOverride,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      })
    : ai;

  try {
    const response = await geminiClient.models.generateContent({
      model: activeModel,
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            { inlineData: { data: rawBase64, mimeType } },
          ],
        },
      ],
      config: { systemInstruction: SYSTEM_INSTRUCTION },
    });

    const text = typeof response.text === "string" ? response.text.trim() : "";
    if (!text) {
      res.status(502).json({ error: "Gemini Vision returned empty text." });
      return;
    }
    res.json({ text, model: activeModel });
  } catch (err) {
    const status = getErrorStatus(err);
    const rawMsg = err instanceof Error ? err.message : String(err);
    res.status(status === 429 ? 429 : 502).json({
      error: `Gemini Vision error (${status}): ${rawMsg.slice(0, 140)}`,
    });
  }
});

async function startServer() {
  if (NODE_ENV === "development") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (req: Request, res: Response) => {
        if (req.path.startsWith("/api/")) {
          res.status(404).json({ error: "API route not found." });
          return;
        }
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`N.O.V.A. server listening on http://localhost:${PORT} (${NODE_ENV})`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start N.O.V.A. server:", err);
  process.exit(1);
});
