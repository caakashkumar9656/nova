import { memo, useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Minus, ExternalLink, Search, Loader2 } from "lucide-react";
import { callFreeAiSearch, loadAiBrainHubSettings } from "../services/aiRouter";

type NewsTab = "KL" | "IN" | "TECH" | "SPORTS";

interface NewsItem {
  title: string;
  link: string;
  pubDate: string;
  source: string;
}

interface NewsCache {
  updatedAt: number;
  items: NewsItem[];
}

interface LiveNewsMiniPanelProps {
  shouldAutoTuck: boolean;
  onLog?: (tag: string, message: string) => void;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;
const DDG_NEWS_URL = "https://duckduckgo.com/?q=latest+news+India&iar=news&ia=news";

const FEEDS: Record<NewsTab, { label: string; primary: string; fallback: string }> = {
  KL: {
    label: "KL",
    primary: "https://www.mathrubhumi.com/sitemaps/mathrubhumi/rss",
    fallback:
      "https://news.google.com/rss/search?q=Kerala&hl=en-IN&gl=IN&ceid=IN:en",
  },
  IN: {
    label: "IN",
    primary: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en",
    fallback:
      "https://news.google.com/rss/search?q=India+breaking+news&hl=en-IN&gl=IN&ceid=IN:en",
  },
  TECH: {
    label: "TECH",
    primary:
      "https://news.google.com/rss/search?q=AI+Technology&hl=en-IN&gl=IN&ceid=IN:en",
    fallback:
      "https://news.google.com/rss/search?q=Technology+News&hl=en-IN&gl=IN&ceid=IN:en",
  },
  SPORTS: {
    label: "SPORTS",
    primary:
      "https://news.google.com/rss/search?q=Football+Cricket&hl=en-IN&gl=IN&ceid=IN:en",
    fallback:
      "https://news.google.com/rss/search?q=Cricket+India&hl=en-IN&gl=IN&ceid=IN:en",
  },
};

const TAB_ORDER: NewsTab[] = ["KL", "IN", "TECH", "SPORTS"];

function cacheKey(tab: NewsTab): string {
  return `nova_live_news_cache_${tab}`;
}

function stripHtmlAndEntities(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeRssItems(rawItems: unknown[]): NewsItem[] {
  const out: NewsItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rawItems.length && out.length < 6; i++) {
    const entry = rawItems[i];
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const link = safeHttpUrl(rec.link ?? rec.url);
    if (!link || seen.has(link)) continue;

    let title = stripHtmlAndEntities(rec.title);
    if (!title) continue;

    let source = stripHtmlAndEntities(rec.author || rec.source || "");
    const trailingDash = title.lastIndexOf(" - ");
    if (trailingDash > 18) {
      const maybeSource = title.slice(trailingDash + 3).trim();
      if (!source && maybeSource.length > 0 && maybeSource.length < 38) {
        source = maybeSource;
        title = title.slice(0, trailingDash).trim();
      } else if (
        source &&
        maybeSource.toLowerCase() === source.toLowerCase()
      ) {
        title = title.slice(0, trailingDash).trim();
      }
    }
    if (!source) {
      try {
        source = new URL(link).hostname.replace(/^www\./, "");
      } catch {
        source = "News";
      }
    }

    seen.add(link);
    out.push({
      title,
      link,
      pubDate: typeof rec.pubDate === "string" ? rec.pubDate : "",
      source,
    });
  }

  return out;
}

function readCache(tab: NewsTab): NewsCache | null {
  try {
    const raw = window.localStorage.getItem(cacheKey(tab));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NewsCache>;
    if (!Array.isArray(parsed.items) || typeof parsed.updatedAt !== "number") {
      return null;
    }
    return { updatedAt: parsed.updatedAt, items: parsed.items };
  } catch {
    return null;
  }
}

function writeCache(tab: NewsTab, items: NewsItem[]): number {
  const updatedAt = Date.now();
  try {
    window.localStorage.setItem(cacheKey(tab), JSON.stringify({ updatedAt, items }));
  } catch {
    // Ignore quota errors
  }
  return updatedAt;
}

function formatRelativeTime(timestampMs: number | null, nowMs: number): string {
  if (!timestampMs) return "Standby";
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return "Updated just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `Updated ${diffHr}h ago`;
}

async function fetchViaRss2Json(feedUrl: string): Promise<NewsItem[]> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const endpoint = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(
      feedUrl
    )}`;
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) throw new Error(`rss2json ${res.status}`);
    const data = (await res.json()) as { status?: string; items?: unknown[] };
    if (data.status !== "ok" || !Array.isArray(data.items)) {
      throw new Error("rss2json invalid payload");
    }
    const items = normalizeRssItems(data.items);
    if (items.length === 0) throw new Error("rss2json empty items");
    return items;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchViaNetlifyFallback(feedUrl: string): Promise<NewsItem[]> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`/api/news-feed?url=${encodeURIComponent(feedUrl)}`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`news-feed ${res.status}`);
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("application/json")) throw new Error("not json");
    const data = (await res.json()) as { status?: string; items?: unknown[] };
    if (data.status !== "ok" || !Array.isArray(data.items)) {
      throw new Error("news-feed invalid");
    }
    const items = normalizeRssItems(data.items);
    if (items.length === 0) throw new Error("news-feed empty");
    return items;
  } finally {
    window.clearTimeout(timer);
  }
}

export const LiveNewsMiniPanel = memo(function LiveNewsMiniPanel({
  shouldAutoTuck,
  onLog,
}: LiveNewsMiniPanelProps) {
  const [activeTab, setActiveTab] = useState<NewsTab>("KL");
  const [collapsed, setCollapsed] = useState<boolean>(shouldAutoTuck);
  const [items, setItems] = useState<NewsItem[]>(() => readCache("KL")?.items ?? []);
  const [updatedAt, setUpdatedAt] = useState<number | null>(
    () => readCache("KL")?.updatedAt ?? null
  );
  const [loading, setLoading] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [ddgMode, setDdgMode] = useState<"off" | "searxng" | "link">("off");
  const [ddgLoading, setDdgLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const activeTabRef = useRef<NewsTab>(activeTab);
  activeTabRef.current = activeTab;

  // Smart Auto-Tuck whenever full YouTube player or News/Search Side Panel opens
  useEffect(() => {
    setCollapsed(shouldAutoTuck);
  }, [shouldAutoTuck]);

  // Isolated 30s ticker solely for the relative "Updated Xm ago" label
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const fetchTabFeed = useCallback(
    async (tab: NewsTab, force = false) => {
      const cached = readCache(tab);
      if (cached && tab === activeTabRef.current) {
        setItems(cached.items);
        setUpdatedAt(cached.updatedAt);
      }

      if (!force && cached && Date.now() - cached.updatedAt < TEN_MINUTES_MS) {
        if (tab === activeTabRef.current) {
          setOfflineFallback(false);
          setDdgMode("off");
        }
        onLog?.("NEWS", `Loaded ${cached.items.length} ${tab} headlines (cached)`);
        return;
      }

      if (tab === activeTabRef.current) {
        setLoading(true);
      }

      const feedCfg = FEEDS[tab];
      let freshItems: NewsItem[] | null = null;

      // 1. Primary RSS via rss2json
      try {
        freshItems = await fetchViaRss2Json(feedCfg.primary);
      } catch {
        // 2. Fallback RSS via rss2json
        try {
          freshItems = await fetchViaRss2Json(feedCfg.fallback);
        } catch {
          // 3. Optional Netlify serverless XML fallback
          try {
            freshItems = await fetchViaNetlifyFallback(feedCfg.fallback);
          } catch {
            freshItems = null;
          }
        }
      }

      if (tab === activeTabRef.current) {
        setLoading(false);
        setDdgMode("off");
      }

      if (freshItems && freshItems.length > 0) {
        const ts = writeCache(tab, freshItems);
        if (tab === activeTabRef.current) {
          setItems(freshItems);
          setUpdatedAt(ts);
          setOfflineFallback(false);
          setActiveIndex(0);
          setNowTick(ts);
        }
        onLog?.("NEWS", `Loaded ${freshItems.length} ${tab} headlines (live)`);
      } else {
        if (tab === activeTabRef.current) {
          setOfflineFallback(true);
          if (cached) {
            setItems(cached.items);
            setUpdatedAt(cached.updatedAt);
          }
        }
        onLog?.(
          "NEWS",
          cached
            ? `${tab} feed offline — showing cached`
            : `${tab} feed temporarily unavailable`
        );
      }
    },
    [onLog]
  );

  // Initial load + category switch
  useEffect(() => {
    void fetchTabFeed(activeTab, false);
  }, [activeTab, fetchTabFeed]);

  // Background 10-minute refresh strictly while tab is visible (zero LLM token burn)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchTabFeed(activeTabRef.current, true);
      }
    }, TEN_MINUTES_MS);
    return () => window.clearInterval(id);
  }, [fetchTabFeed]);

  // Gentle auto-cycle & highlight through headlines, paused on mouse hover
  useEffect(() => {
    if (collapsed || hovered || ddgMode === "link" || items.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, [collapsed, hovered, ddgMode, items.length]);

  useEffect(() => {
    if (collapsed || hovered || ddgMode === "link") return;
    const node = itemRefs.current[activeIndex];
    const container = listRef.current;
    if (node && container) {
      const top = node.offsetTop - container.offsetTop;
      const bottom = top + node.offsetHeight;
      if (top < container.scrollTop || bottom > container.scrollTop + container.clientHeight) {
        container.scrollTo({ top: Math.max(0, top - 6), behavior: "smooth" });
      }
    }
  }, [activeIndex, collapsed, hovered, ddgMode]);

  // Manual DDG button click ONLY (never on 10-minute auto-timer)
  const handleDdgClick = useCallback(async () => {
    const hub = loadAiBrainHubSettings();
    const freeAiCfg = hub.providers.freeai;
    const hasFreeAiKey = Boolean(freeAiCfg?.apiKey?.trim()) || hub.connectionMode === "proxy";

    if (!freeAiCfg?.enabled || !hasFreeAiKey) {
      setDdgMode("link");
      onLog?.("NEWS", "DDG news link ready (no Free.ai key)");
      return;
    }

    setDdgLoading(true);
    try {
      const res = await callFreeAiSearch(
        freeAiCfg,
        "latest breaking news Kerala India today",
        hub.connectionMode,
        onLog
      );
      if (res.cards.length > 0) {
        const mapped: NewsItem[] = res.cards.slice(0, 6).map((c) => ({
          title: c.title,
          link: c.url,
          pubDate: "",
          source: c.source || c.domain,
        }));
        setItems(mapped);
        setUpdatedAt(Date.now());
        setNowTick(Date.now());
        setOfflineFallback(false);
        setDdgMode("searxng");
        setActiveIndex(0);
        onLog?.("NEWS", `DDG/SearXNG loaded ${mapped.length} live results`);
      } else {
        setDdgMode("link");
      }
    } catch {
      setDdgMode("link");
      onLog?.("NEWS", "Free.ai search unavailable — showing DDG link");
    } finally {
      setDdgLoading(false);
    }
  }, [onLog]);

  // Collapsed Pill Button
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        aria-label="Open Live News panel"
        className="nova-glass fixed bottom-24 right-4 z-20 hidden items-center gap-1.5 rounded-full border border-[rgba(var(--nova-accent-rgb),0.45)] px-3 py-1.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-[var(--nova-text)] shadow-[0_0_14px_rgba(var(--nova-accent-rgb),0.2)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.14)] lg:flex"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
        <span>LIVE NEWS</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Live News Feed"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="nova-glass fixed bottom-24 right-4 z-20 hidden max-h-[290px] w-[265px] flex-col overflow-hidden rounded-xl border border-[rgba(var(--nova-accent-rgb),0.36)] shadow-[0_0_20px_rgba(var(--nova-accent-rgb),0.16)] lg:flex"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[rgba(var(--nova-accent-rgb),0.18)] bg-[rgba(3,10,19,0.72)] px-2.5 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
            <span
              className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[var(--nova-text)]"
              style={{ fontFamily: "var(--font-display)" }}
            >
              LIVE NEWS
            </span>
            {ddgMode === "searxng" && (
              <span className="rounded border border-[rgba(var(--nova-accent-rgb),0.45)] bg-[rgba(var(--nova-accent-rgb),0.14)] px-1 font-mono text-[8px] text-[var(--nova-accent)]">
                DDG/SEARXNG
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate font-mono text-[9px] text-[var(--nova-muted)]">
            {offlineFallback && items.length > 0
              ? "Offline · showing cached"
              : formatRelativeTime(updatedAt, nowTick)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={ddgLoading}
            onClick={() => void handleDdgClick()}
            title="Search live breaking news via Free.ai SearXNG / DuckDuckGo"
            aria-label="Live DDG News Search"
            className="flex h-6 items-center gap-0.5 rounded border border-[rgba(var(--nova-accent-rgb),0.3)] bg-[rgba(var(--nova-accent-rgb),0.08)] px-1.5 font-mono text-[9px] font-semibold text-[var(--nova-accent)] transition-colors hover:border-[var(--nova-accent)] hover:bg-[rgba(var(--nova-accent-rgb),0.2)] disabled:opacity-50"
          >
            {ddgLoading ? (
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
            ) : (
              <Search className="h-2.5 w-2.5" />
            )}
            <span>DDG</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchTabFeed(activeTab, true)}
            title="Refresh headlines"
            aria-label="Refresh news headlines"
            className="flex h-6 w-6 items-center justify-center rounded border border-[rgba(var(--nova-accent-rgb),0.24)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Minimize Live News"
            aria-label="Minimize Live News"
            className="flex h-6 w-6 items-center justify-center rounded border border-[rgba(var(--nova-accent-rgb),0.24)] text-[var(--nova-muted)] transition-colors hover:border-[var(--nova-accent)] hover:text-[var(--nova-accent)]"
          >
            <Minus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* 4 Compact Category Tabs */}
      <div className="grid shrink-0 grid-cols-4 gap-1 border-b border-[rgba(var(--nova-accent-rgb),0.14)] bg-[rgba(3,10,19,0.45)] px-2 py-1.5">
        {TAB_ORDER.map((tab) => {
          const active = tab === activeTab && ddgMode === "off";
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setDdgMode("off");
                setActiveTab(tab);
              }}
              className={`rounded border py-0.5 font-mono text-[9px] font-semibold tracking-wider transition-colors ${
                active
                  ? "border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.22)] text-[var(--nova-text)]"
                  : "border-transparent text-[var(--nova-muted)] hover:bg-[rgba(var(--nova-accent-rgb),0.08)] hover:text-[var(--nova-text)]"
              }`}
            >
              {FEEDS[tab].label}
            </button>
          );
        })}
      </div>

      {/* Headlines Body */}
      <div
        ref={listRef}
        className="nova-scroll flex-1 space-y-1.5 overflow-y-auto px-2.5 py-2"
      >
        {ddgMode === "link" ? (
          <a
            href={DDG_NEWS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--nova-accent)] bg-[rgba(var(--nova-accent-rgb),0.14)] px-3 py-2.5 text-[11px] font-medium text-[var(--nova-text)] transition-colors hover:bg-[rgba(var(--nova-accent-rgb),0.24)]"
          >
            <div>
              <p className="font-semibold">Open DuckDuckGo News</p>
              <p className="mt-0.5 text-[10px] text-[var(--nova-muted)]">
                Latest headlines · India &amp; Kerala
              </p>
            </div>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--nova-accent)]" />
          </a>
        ) : items.length === 0 ? (
          <div className="py-6 text-center font-mono text-[10px] text-[var(--nova-muted)]">
            {loading ? "Fetching live headlines..." : "No cached headlines yet."}
          </div>
        ) : (
          items.map((item, idx) => {
            const isHighlighted = idx === activeIndex;
            return (
              <a
                key={`${item.link}-${idx}`}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                onMouseEnter={() => setActiveIndex(idx)}
                className={`group block rounded-lg border px-2 py-1.5 transition-colors ${
                  isHighlighted
                    ? "border-[rgba(var(--nova-accent-rgb),0.55)] bg-[rgba(var(--nova-accent-rgb),0.14)]"
                    : "border-[rgba(var(--nova-accent-rgb),0.12)] bg-[rgba(4,14,24,0.52)] hover:border-[rgba(var(--nova-accent-rgb),0.4)] hover:bg-[rgba(var(--nova-accent-rgb),0.1)]"
                }`}
              >
                <p className="line-clamp-2 text-[11px] leading-snug text-[var(--nova-text)]/95 group-hover:text-white">
                  {item.title}
                </p>
                <div className="mt-1 flex items-center justify-between gap-1.5 font-mono text-[9px] text-[var(--nova-muted)]">
                  <span className="truncate text-[var(--nova-accent)]/85">
                    {item.source}
                  </span>
                  <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60 group-hover:opacity-100" />
                </div>
              </a>
            );
          })
        )}
      </div>
    </aside>
  );
});
