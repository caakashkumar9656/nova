import type { YouTubeVideo } from "../types/nova";

const VALID_VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;

function decodeHtmlEntities(input: string): string {
  if (typeof document === "undefined") {
    return input
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }
  const textarea = document.createElement("textarea");
  textarea.innerHTML = input;
  return textarea.value;
}

interface YouTubeSearchItem {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
}

interface YouTubeSearchApiResponse {
  items?: YouTubeSearchItem[];
  error?: {
    code?: number;
    message?: string;
  };
}

export async function searchYouTubeVideos(
  query: string,
  apiKey: string
): Promise<YouTubeVideo[]> {
  const endpoint = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=6&q=${encodeURIComponent(
    query
  )}&key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint);
  const data = (await response.json()) as YouTubeSearchApiResponse;

  if (!response.ok || data.error) {
    const code = data.error?.code || response.status;
    const msg = data.error?.message || "YouTube API request failed.";
    throw new Error(`YouTube API (${code}): ${msg}`);
  }

  const items = Array.isArray(data.items) ? data.items : [];
  const videos: YouTubeVideo[] = [];

  for (const item of items) {
    const videoId = item.id?.videoId || "";
    if (!VALID_VIDEO_ID.test(videoId)) continue;

    const snippet = item.snippet;
    const title = decodeHtmlEntities(snippet?.title || "YouTube Video");
    const channelTitle = decodeHtmlEntities(snippet?.channelTitle || "YouTube");
    const thumbnail =
      snippet?.thumbnails?.high?.url ||
      snippet?.thumbnails?.medium?.url ||
      snippet?.thumbnails?.default?.url ||
      "";

    videos.push({
      videoId,
      title,
      channelTitle,
      thumbnail,
      publishedAt: snippet?.publishedAt,
    });
  }

  return videos;
}
