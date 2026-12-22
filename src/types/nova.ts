export type NovaState = "idle" | "listening" | "thinking" | "speaking";

export type VoiceLang = "ml-IN" | "en-IN" | "en-US";

export type ResourceKind = "video" | "article" | "research";

export interface ResourceCard {
  id: string;
  title: string;
  snippet: string;
  source: string;
  domain: string;
  url: string;
  kind: ResourceKind;
}

export interface YouTubeVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  publishedAt?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  cardsCount?: number;
}

export interface ChatApiResponse {
  reply: string;
  action?: string | null;
  cards: ResourceCard[];
  searchQueries: string[];
  openPanel: boolean;
  playIntent?: boolean;
  youtubeQuery?: string;
  notice?: string;
  error?: string;
}

export type CapabilityType =
  | "CHAT"
  | "SEARCH"
  | "IMAGE_GEN"
  | "IMAGE_EDIT"
  | "UPSCALE"
  | "REMOVE_BG"
  | "TTS"
  | "MUSIC_GEN"
  | "STT"
  | "OCR"
  | "TRANSLATE";

export type NovaArtifactType = "image" | "audio" | "search" | "text" | "code" | "error";

export interface NovaArtifact {
  id: string;
  type: NovaArtifactType;
  capability?: CapabilityType;
  provider: string;
  model: string;
  prompt: string;
  url?: string;
  dataUri?: string;
  mimeType?: string;
  text?: string;
  language?: string;
  sources?: ResourceCard[];
  errorDetails?: string[];
  showProxyHint?: boolean;
  createdAt: number;
}

export interface AttachedFile {
  name: string;
  mimeType: string;
  kind: "image" | "audio";
  file: File;
  previewUrl?: string;
}
