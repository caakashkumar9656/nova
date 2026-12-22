// Optional Netlify Serverless RSS Fallback for N.O.V.A. Live News Mini Panel
// Strict HTTPS allowlist: mathrubhumi.com and news.google.com only.

const ALLOWED_RSS_HOSTS = new Set(["www.mathrubhumi.com", "news.google.com"]);

function decodeEntities(input) {
  return String(input || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x110000
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = block.match(re);
  return match ? decodeEntities(match[1]) : "";
}

function safeArticleUrl(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function parseRssItems(xmlText) {
  const items = [];
  const itemMatches = String(xmlText || "").match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];

  for (let i = 0; i < itemMatches.length && items.length < 8; i++) {
    const block = itemMatches[i];
    let title = extractTag(block, "title");
    const link = safeArticleUrl(extractTag(block, "link"));
    const pubDate = extractTag(block, "pubDate");
    const author = extractTag(block, "source") || extractTag(block, "author");

    if (!title || !link) continue;
    if (author && title.endsWith(` - ${author}`)) {
      title = title.slice(0, -(author.length + 3)).trim();
    }

    items.push({ title, link, pubDate, author });
  }
  return items;
}

function jsonResponse(statusCode, body, origin) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=300",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  return {
    statusCode,
    headers,
    body: JSON.stringify(body),
  };
}

exports.handler = async function handler(event) {
  const origin = event.headers?.origin || event.headers?.Origin || "";

  if (event.httpMethod === "OPTIONS") {
    const headers = {
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };
    if (origin) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Vary"] = "Origin";
    }
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "GET") {
    return jsonResponse(405, { status: "error", error: "Method not allowed." }, origin);
  }

  const rawUrl = event.queryStringParameters?.url || "";
  let parsedUrl;
  try {
    parsedUrl = new URL(String(rawUrl).trim());
  } catch {
    return jsonResponse(400, { status: "error", error: "Invalid RSS URL." }, origin);
  }

  if (parsedUrl.protocol !== "https:") {
    return jsonResponse(400, { status: "error", error: "Only HTTPS RSS URLs are allowed." }, origin);
  }
  if (parsedUrl.username || parsedUrl.password) {
    return jsonResponse(400, { status: "error", error: "Embedded credentials are not allowed." }, origin);
  }
  if (!ALLOWED_RSS_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
    return jsonResponse(403, { status: "error", error: "RSS host is not allowlisted." }, origin);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const upstream = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; NOVA-NewsReader/1.0)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      return jsonResponse(
        upstream.status,
        { status: "error", error: `Upstream RSS failed (${upstream.status}).` },
        origin
      );
    }

    const xml = await upstream.text();
    const items = parseRssItems(xml);
    return jsonResponse(200, { status: "ok", items }, origin);
  } catch (err) {
    clearTimeout(timer);
    if (err?.name === "AbortError") {
      return jsonResponse(504, { status: "error", error: "RSS fetch timed out." }, origin);
    }
    return jsonResponse(502, { status: "error", error: "Failed to fetch RSS feed." }, origin);
  }
};
