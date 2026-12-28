export interface VideoInfo {
  id: string;
  title: string;
  url: string;
  channelName: string;
  channelUrl: string;
  duration: number;
  publishedAt: string;
  thumbnailUrl?: string;
  liveStatus?: string;
  categories?: string[];
  viewCount?: number;
  description?: string;
  /** YouTube "Most replayed" curve (0..1 per segment), when the video has one. */
  heatmap?: HeatSegment[];
}

export interface HeatSegment {
  start: number;
  end: number;
  value: number;
}

export interface DownloadedVideo extends VideoInfo {
  filePath: string;
  audioPath: string;
  fileSize: number;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
}

export interface Transcript {
  videoId: string;
  segments: TranscriptSegment[];
  words: TranscriptWord[];
  fullText: string;
  language: string;
  duration: number;
}

/** Virality sub-scores, each 1-10 (Opus-style hook / flow / engagement / trend). */
export interface ScoreBreakdown {
  hook: number;
  flow: number;
  engagement: number;
  trend: number;
}

/** B-roll cue: show stock footage matching `query` (English) starting at `at` seconds into the clip. */
export interface BrollCue {
  at: number;
  query: string;
}

export interface ShortClip {
  id: string;
  videoId: string;
  title: string;
  /** Name of the person presenting/speaking in this clip, when identifiable */
  presenter?: string;
  description: string;
  startTime: number;
  endTime: number;
  duration: number;
  viralScore: number;
  reason: string;
  transcript: TranscriptSegment[];
  words: TranscriptWord[];
  hashtags: string[];
  scoreBreakdown?: ScoreBreakdown;
  /** Words worth emphasising in captions. */
  keywords?: string[];
  /** Short pt-BR question or stake for the hook card (falls back to the title). */
  hookLine?: string;
  broll?: BrollCue[];
}

export interface GeneratedShort {
  id: string;
  clip: ShortClip;
  outputPath: string;
  subtitlePath: string;
  originalVideoUrl: string;
  originalVideoTitle: string;
  channelName: string;
  telegramMessageId?: number;
  status: "pending" | "processing" | "completed" | "failed";
  error?: string;
  createdAt: string;
}

export interface YouTubeAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export interface ManagedRunContext {
  runId: string;
  channelId: string;
  channelName: string;
  accountId?: string;
  publishingAccounts?: any[]; // For legacy compatibility in youtube.service.ts
  focusLabels: string[];
  affiliateLinks?: { name: string; url: string }[];
  logoPath?: string | null;
  /** Whether finished videos wait for a human before going public. */
  approvalMode?: "default" | "manual" | "auto";
}
