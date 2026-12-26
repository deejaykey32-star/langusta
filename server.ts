import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const ALLOWED_TRANSLATIONS = new Set(['UBG18', 'BW', 'BG']);
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const TRANSCRIPT_CACHE_DIR = path.resolve(__dirname, '.transcript-cache');

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface CachedEntry<T> {
  value: T;
  expiresAt: number;
}

class BoundedCache<T> {
  private map = new Map<string, CachedEntry<T>>();
  constructor(private maxSize = 250, private ttlMs = 1000 * 60 * 60 * 6) {}

  get(key: string): T | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return null;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.map.size >= this.maxSize) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey) this.map.delete(oldestKey);
    }
    this.map.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }
}

export interface BibleVerseDto {
  verse: number;
  text: string;
}

export interface YouTubeVideoDto {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  durationSeconds: number;
  thumbnail: string;
  score: number;
}

export interface TranscriptWordDto {
  text: string;
  start: number;
  end: number;
}

export type TranscriptSectionKind = 'wstep' | 'czytanie' | 'komentarz';

export interface TranscriptSegmentDto {
  start: number;
  end: number;
  section?: TranscriptSectionKind;
  text: string;
  words: TranscriptWordDto[];
}

export interface TranscriptPayloadDto {
  available: boolean;
  source?: 'youtube_captions' | 'gemini_video' | 'gemini_summary';
  language?: string;
  segments: TranscriptSegmentDto[];
}

const bibleCache = new BoundedCache<BibleVerseDto[]>(300, 1000 * 60 * 60 * 24);
const ytSearchCache = new BoundedCache<YouTubeVideoDto[]>(300, 1000 * 60 * 60 * 12);
const transcriptCache = new BoundedCache<TranscriptPayloadDto>(150, 1000 * 60 * 60 * 24 * 7);
const inFlightTranscripts = new Map<string, Promise<TranscriptPayloadDto>>();

function readDiskTranscript(videoId: string): TranscriptPayloadDto | null {
  try {
    const file = path.join(TRANSCRIPT_CACHE_DIR, `${videoId}.json`);
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as TranscriptPayloadDto;
    if (raw && raw.available && Array.isArray(raw.segments) && raw.segments.length > 0) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

function writeDiskTranscript(videoId: string, payload: TranscriptPayloadDto): void {
  try {
    if (!payload.available || payload.segments.length === 0) return;
    if (!fs.existsSync(TRANSCRIPT_CACHE_DIR)) {
      fs.mkdirSync(TRANSCRIPT_CACHE_DIR, { recursive: true });
    }
    const file = path.join(TRANSCRIPT_CACHE_DIR, `${videoId}.json`);
    fs.writeFileSync(file, JSON.stringify(payload), 'utf8');
  } catch {
    // non-fatal disk cache failure
  }
}

function buildTimedWordsForSegment(
  text: string,
  startSec: number,
  endSec: number
): TranscriptWordDto[] {
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return [];
  const totalChars = Math.max(
    1,
    parts.reduce((acc, w) => acc + Array.from(w).length, 0)
  );
  const duration = Math.max(0.5, endSec - startSec);
  const words: TranscriptWordDto[] = [];
  let cursor = startSec;
  for (const w of parts) {
    const len = Math.max(1, Array.from(w).length);
    const wDur = (len / totalChars) * duration;
    words.push({
      text: w,
      start: Number(cursor.toFixed(3)),
      end: Number((cursor + wDur).toFixed(3)),
    });
    cursor += wDur;
  }
  return words;
}

function stripHtmlAndFootnotes(raw: string): string {
  return raw
    .replace(/<S>[\s\S]*?<\/S>/gi, '')
    .replace(/<sup>[\s\S]*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePolish(str: string): string {
  return str
    .replace(/\u00a0/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDurationToSeconds(durationText: string): number {
  if (!durationText) return 0;
  const parts = durationText.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function extractVideosFromYtHtml(html: string): YouTubeVideoDto[] {
  const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!match?.[1]) return [];

  let data: any;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return [];
  }

  const contents =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const videos: YouTubeVideoDto[] = [];
  const seen = new Set<string>();

  for (const section of contents) {
    const items = section?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const vr = item?.videoRenderer;
      if (!vr?.videoId || !VIDEO_ID_REGEX.test(vr.videoId) || seen.has(vr.videoId)) continue;
      seen.add(vr.videoId);

      const title =
        vr.title?.runs?.map((r: any) => r.text).join('') ||
        vr.title?.simpleText ||
        '';
      const channel =
        vr.ownerText?.runs?.map((r: any) => r.text).join('') ||
        vr.longBylineText?.runs?.map((r: any) => r.text).join('') ||
        '';
      const duration = vr.lengthText?.simpleText || '';
      const durationSeconds = parseDurationToSeconds(duration);
      const thumbs = vr.thumbnail?.thumbnails || [];
      const thumbnail =
        thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`;

      videos.push({
        videoId: vr.videoId,
        title,
        channel,
        duration,
        durationSeconds,
        thumbnail,
        score: 0,
      });
    }
  }

  return videos;
}

async function searchYouTubeRaw(query: string): Promise<YouTubeVideoDto[]> {
  const cacheKey = query.trim().toLowerCase();
  const cached = ytSearchCache.get(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pl&gl=PL`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.8',
      },
    });
    clearTimeout(timer);

    if (!resp.ok) return [];
    const html = await resp.text();
    const parsed = extractVideosFromYtHtml(html).slice(0, 12);
    ytSearchCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return [];
  }
}

function scoreChapterCandidate(
  video: YouTubeVideoDto,
  bookName: string,
  chapter: number
): number {
  const normTitle = normalizePolish(video.title);
  const normChannel = normalizePolish(video.channel);
  const normBook = normalizePolish(bookName)
    .replace(/^ksiega\s+/, '')
    .replace(/^ewangelia\s+(wedlug\s+sw\.\s*)?/, '')
    .replace(/^list\s+(do\s+|sw\.\s*)?/, '')
    .trim();

  let score = 0;

  if (normChannel.includes('langusta na palmie')) score += 80;
  else if (normChannel.includes('szustak') || normChannel.includes('langusta')) score += 45;

  const bookTokens = normBook.split(/\s+/).filter((t) => t.length >= 3);
  let matchedBookTokens = 0;
  for (const token of bookTokens) {
    if (normTitle.includes(token.slice(0, Math.min(token.length, 6)))) {
      matchedBookTokens++;
      score += 35;
    }
  }
  if (bookTokens.length > 0 && matchedBookTokens === 0) {
    score -= 120;
  } else if (matchedBookTokens > 0) {
    score += 45;
  }

  const padded = String(chapter).padStart(2, '0');
  const exactChapterRegex = new RegExp(`(?:rozdzial|rozdz\\.?|psalm|\\|\\||\\b)\\s*0*${chapter}\\b`);
  if (
    normTitle.includes(`rozdzial ${padded}`) ||
    normTitle.includes(`rozdzial ${chapter}`) ||
    normTitle.includes(`psalm ${padded}`) ||
    normTitle.includes(`psalm ${chapter}`)
  ) {
    score += 55;
  } else if (exactChapterRegex.test(normTitle)) {
    score += 20;
  }

  if (video.title.includes('||')) score += 20;
  if (normTitle.includes('czytamy')) score += 15;

  if (video.durationSeconds >= 120) score += 10;
  if (video.durationSeconds > 0 && video.durationSeconds < 60) score -= 35;

  return score;
}

/**
 * Strictly checks whether a YouTube video genuinely relates to the EXACT requested book & chapter,
 * rejecting other chapters from the same "Czytamy całe Pismo Święte" series (e.g., rejecting Mt 10 when reading Mt 1).
 */
function isStrictlyRelatedToChapter(
  video: YouTubeVideoDto,
  bookName: string,
  bookAbbr: string,
  chapter: number
): boolean {
  const normChannel = normalizePolish(video.channel);
  if (!normChannel.includes('langusta') && !normChannel.includes('szustak')) {
    return false;
  }

  const normTitle = normalizePolish(video.title);

  // Reject any explicit chapter reading video belonging to a DIFFERENT chapter number
  const otherRozdzial = normTitle.match(/(?:rozdzial|rozdz\.?)\s*0*(\d+)/);
  if (otherRozdzial) {
    const num = Number.parseInt(otherRozdzial[1], 10);
    if (num !== chapter) return false;
  }

  // Reject any explicit Psalm video belonging to a DIFFERENT psalm number
  const normBook = normalizePolish(bookName);
  if (normBook.includes('psalm')) {
    const otherPs = normTitle.match(/(?:psalm|ps\.?)\s*0*(\d+)/);
    if (otherPs && Number.parseInt(otherPs[1], 10) !== chapter) return false;
  }

  // Build strict positive match checks for this exact book + chapter
  const cleanBookStem = normBook
    .replace(/^ksiega\s+/, '')
    .replace(/^ewangelia\s+(wedlug\s+sw\.\s*)?/, '')
    .replace(/^list\s+(do\s+|sw\.\s*)?/, '')
    .replace(/^\d+\s+/, '')
    .trim();
  const stemTokens = cleanBookStem.split(/\s+/).filter((t) => t.length >= 3);
  const hasBookName =
    stemTokens.length > 0 &&
    stemTokens.some((tok) => normTitle.includes(tok.slice(0, Math.min(tok.length, 6))));

  const normAbbr = normalizePolish(bookAbbr).replace(/\s+/g, '\\s*');
  const abbrWithChapterRegex = new RegExp(`\\b${normAbbr}\\.?\\s*0*${chapter}(?:\\s*[,:\\-–]|\\b)`);
  const bookWithChapterRegex = new RegExp(
    `(?:rozdzial|rozdz\\.?|psalm)\\s*0*${chapter}\\b`
  );
  const numericRefAfterBook =
    hasBookName && new RegExp(`\\b0*${chapter}(?:\\s*[,:\\-–]|\\s|$)`).test(normTitle);

  return abbrWithChapterRegex.test(normTitle) || (hasBookName && bookWithChapterRegex.test(normTitle)) || numericRefAfterBook;
}

function scoreSeriesCandidate(video: YouTubeVideoDto, query: string): number {
  const normTitle = normalizePolish(video.title);
  const normChannel = normalizePolish(video.channel);
  const tokens = normalizePolish(query)
    .split(/\s+/)
    .filter((t) => t.length >= 2 && t !== 'langusta' && t !== 'palmie' && t !== 'na');

  let score = 0;
  if (normChannel.includes('langusta na palmie')) score += 80;
  else if (normChannel.includes('szustak') || normChannel.includes('langusta')) score += 45;

  for (const token of tokens) {
    if (normTitle.includes(token)) score += 18;
  }
  if (video.durationSeconds >= 180) score += 8;
  return score;
}

async function fetchYouTubeTranscript(videoId: string): Promise<TranscriptPayloadDto> {
  const cached = transcriptCache.get(videoId);
  if (cached?.available) return cached;

  const fromDisk = readDiskTranscript(videoId);
  if (fromDisk) {
    transcriptCache.set(videoId, fromDisk);
    return fromDisk;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=pl`, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.8',
      },
    });
    clearTimeout(timer);

    if (!resp.ok) {
      return { available: false, segments: [] };
    }

    const html = await resp.text();
    const tracksMatch = html.match(/"captionTracks":(\[[\s\S]*?\]),"audioTracks"/);
    if (!tracksMatch?.[1]) {
      return { available: false, segments: [] };
    }

    const tracks = JSON.parse(tracksMatch[1]) as Array<{
      baseUrl?: string;
      languageCode?: string;
      kind?: string;
    }>;

    const chosen =
      tracks.find((t) => t.languageCode === 'pl' && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode === 'pl') ||
      tracks[0];

    if (!chosen?.baseUrl) {
      return { available: false, segments: [] };
    }

    const jsonUrl = chosen.baseUrl.includes('fmt=')
      ? chosen.baseUrl.replace(/fmt=[^&]+/, 'fmt=json3')
      : `${chosen.baseUrl}&fmt=json3`;

    const trResp = await fetch(jsonUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      },
    });
    if (!trResp.ok) {
      return { available: false, segments: [] };
    }

    const json3 = (await trResp.json()) as {
      events?: Array<{
        tStartMs?: number;
        dDurationMs?: number;
        segs?: Array<{ utf8?: string; tOffsetMs?: number }>;
      }>;
    };

    const segments: TranscriptSegmentDto[] = [];
    for (const ev of json3.events || []) {
      if (!ev.segs || typeof ev.tStartMs !== 'number') continue;
      const segStart = ev.tStartMs / 1000;
      const segDuration = Math.max(0.4, (ev.dDurationMs || 2500) / 1000);
      const rawText = ev.segs.map((s) => s.utf8 || '').join('');
      const cleanText = rawText.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!cleanText) continue;

      const words: TranscriptWordDto[] = [];
      for (const s of ev.segs) {
        const piece = (s.utf8 || '').replace(/\n+/g, ' ').trim();
        if (!piece) continue;
        const wStart = segStart + (s.tOffsetMs || 0) / 1000;
        const parts = piece.split(/\s+/).filter(Boolean);
        parts.forEach((p, idx) => {
          words.push({
            text: p,
            start: wStart + idx * 0.12,
            end: wStart + (idx + 1) * 0.18,
          });
        });
      }

      for (let i = 0; i < words.length; i++) {
        if (i < words.length - 1) {
          words[i].end = Math.max(words[i].start + 0.08, words[i + 1].start);
        } else {
          words[i].end = Math.max(words[i].start + 0.15, segStart + segDuration);
        }
      }

      segments.push({
        start: segStart,
        end: segStart + segDuration,
        text: cleanText,
        words,
      });
    }

    const result: TranscriptPayloadDto = {
      available: segments.length > 0,
      source: 'youtube_captions',
      language: chosen.languageCode,
      segments,
    };
    if (result.available) {
      transcriptCache.set(videoId, result);
      writeDiskTranscript(videoId, result);
    }
    return result;
  } catch {
    return { available: false, segments: [] };
  }
}

function parseTimestampToSeconds(ts: string): number {
  const parts = ts.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseCompactTranscriptText(rawText: string): TranscriptSegmentDto[] {
  const lines = rawText
    .replace(/```[a-z]*\n?/gi, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: Array<{ start: number; section: TranscriptSectionKind; text: string }> = [];
  const lineRegex =
    /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:\|\s*(wstep|wstęp|czytanie|komentarz))?\]?\s*[-–:]?\s*(.+)$/i;

  for (const line of lines) {
    const m = line.match(lineRegex);
    if (m) {
      const start = parseTimestampToSeconds(m[1]);
      const rawSec = (m[2] || '').toLowerCase();
      const section: TranscriptSectionKind =
        rawSec.startsWith('wst') ? 'wstep' : rawSec === 'czytanie' ? 'czytanie' : 'komentarz';
      const text = m[3].replace(/\s+/g, ' ').trim();
      if (text) {
        parsed.push({ start, section, text });
      }
    } else if (parsed.length > 0 && !line.startsWith('#')) {
      // Continuation of previous spoken line
      parsed[parsed.length - 1].text = `${parsed[parsed.length - 1].text} ${line}`.trim();
    }
  }

  // Fallback if model omitted timestamps completely
  if (parsed.length === 0 && rawText.trim().length > 40) {
    const fallbackParagraphs = rawText
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length > 20);
    let cursor = 0;
    for (const p of fallbackParagraphs) {
      const wordCount = p.split(/\s+/).length;
      const estDur = Math.max(4, Math.round(wordCount / 2.4));
      parsed.push({ start: cursor, section: 'komentarz', text: p });
      cursor += estDur;
    }
  }

  parsed.sort((a, b) => a.start - b.start);

  const segments: TranscriptSegmentDto[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const cur = parsed[i];
    const nextStart = i < parsed.length - 1 ? parsed[i + 1].start : NaN;
    const wordCount = cur.text.split(/\s+/).filter(Boolean).length;
    const estimatedEnd = cur.start + Math.max(2, wordCount / 2.3);
    const end =
      Number.isFinite(nextStart) && nextStart > cur.start
        ? nextStart
        : Math.max(cur.start + 1.5, estimatedEnd);

    segments.push({
      start: cur.start,
      end,
      section: cur.section,
      text: cur.text,
      words: buildTimedWordsForSegment(cur.text, cur.start, end),
    });
  }

  return segments;
}

function isRecitationError(err: any): boolean {
  const code = String(err?.code || err?.error?.code || '').toLowerCase();
  const body = typeof err?.body === 'string' ? err.body.toLowerCase() : '';
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'recitation' ||
    body.includes('"recitation"') ||
    msg.includes('recitation') ||
    msg.includes('copyright')
  );
}

async function generateFullTranscriptFromVideo(videoId: string): Promise<TranscriptPayloadDto> {
  const existingMem = transcriptCache.get(videoId);
  if (existingMem?.available) return existingMem;

  const existingDisk = readDiskTranscript(videoId);
  if (existingDisk) {
    transcriptCache.set(videoId, existingDisk);
    return existingDisk;
  }

  const inflight = inFlightTranscripts.get(videoId);
  if (inflight) return inflight;

  const task = (async (): Promise<TranscriptPayloadDto> => {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('MISSING_GEMINI_API_KEY');
    }

    const verbatimPrompt = {
      model: 'gemini-helium',
      system_instruction:
        'Transkrybuj CAŁY film słowo w słowo po polsku (wstęp, całe czytanie fragmentu Biblii oraz cały komentarz i zakończenie o. Adama Szustaka OP). Nie streszczaj i nie pomijaj zdań. Każda wypowiedź w osobnej linii dokładnie w formacie:\n[MM:SS|wstep] tekst\n[MM:SS|czytanie] tekst\n[MM:SS|komentarz] tekst\nNie dodawaj markdown, nagłówków ani wstępnych wyjaśnień.',
      input: [
        { type: 'video' as const, uri: `https://www.youtube.com/watch?v=${videoId}` },
        {
          type: 'text' as const,
          text: 'Wypisz pełną, dosłowną transkrypcję słowo w słowo całego tego filmu po polsku wraz ze znacznikami czasu.',
        },
      ],
      generation_config: { thinking_level: 'minimal' as const },
      store: false,
    };

    const nonRecitationPrompt = {
      model: 'gemini-helium',
      system_instruction:
        'Przeanalizuj ten film z YouTube po polsku. Zwróć szczegółowy, chronologiczny zapis całego odcinka dokładnie w liniach:\n[MM:SS|wstep] szczegółowe przedstawienie wstępu o. Adama Szustaka OP własnymi słowami\n[MM:SS|czytanie] numery wersetów i dokładne omówienie czytanego fragmentu Biblii (bez dosłownego przepisywania chronionego przekładu)\n[MM:SS|komentarz] szczegółowy zapis myśli, przykładów, teologii i wniosków z komentarza o. Adama Szustaka OP własnymi słowami, zachowując kolejność wątków i jak najwięcej szczegółów ze znacznikami czasu\nNie dodawaj markdown, nagłówków ani wstępnych wyjaśnień.',
      input: [
        { type: 'video' as const, uri: `https://www.youtube.com/watch?v=${videoId}` },
        {
          type: 'text' as const,
          text: 'Przygotuj chronologiczny, szczegółowy zapis ze znacznikami czasu całego tego odcinka (wstęp, czytanie ze wskazaniem wersetów oraz cały komentarz) własnymi słowami.',
        },
      ],
      generation_config: { thinking_level: 'minimal' as const },
      store: false,
    };

    let lastErr: unknown;
    let outputText = '';
    let usedFallback = false;

    try {
      const interaction = await ai.interactions.create(verbatimPrompt);
      outputText = interaction.output_text?.trim() || '';
    } catch (err) {
      if (isRecitationError(err)) {
        // Verbatim biblical translation triggered API recitation filter: switch immediately to non-recitation chronological mode
        usedFallback = true;
      } else {
        lastErr = err;
        console.error(`Transcript verbatim attempt failed for ${videoId}:`, err);
        await new Promise((r) => setTimeout(r, 1200));
        try {
          const retryInteraction = await ai.interactions.create(verbatimPrompt);
          outputText = retryInteraction.output_text?.trim() || '';
          lastErr = undefined;
        } catch (retryErr) {
          if (isRecitationError(retryErr)) {
            usedFallback = true;
            lastErr = undefined;
          } else {
            lastErr = retryErr;
            console.error(`Transcript retry attempt failed for ${videoId}:`, retryErr);
          }
        }
      }
    }

    if (usedFallback && !outputText) {
      try {
        const fallbackInteraction = await ai.interactions.create(nonRecitationPrompt);
        outputText = fallbackInteraction.output_text?.trim() || '';
        lastErr = undefined;
      } catch (fallbackErr) {
        lastErr = fallbackErr;
        console.error(`Transcript non-recitation fallback failed for ${videoId}:`, fallbackErr);
      }
    }

    if (!outputText && lastErr) {
      throw lastErr;
    }

    const normalizedSegments = parseCompactTranscriptText(outputText);

    const result: TranscriptPayloadDto = {
      available: normalizedSegments.length > 0,
      source: usedFallback ? 'gemini_summary' : 'gemini_video',
      language: 'pl',
      segments: normalizedSegments,
    };

    if (result.available) {
      transcriptCache.set(videoId, result);
      writeDiskTranscript(videoId, result);
    }

    return result;
  })();

  inFlightTranscripts.set(videoId, task);
  try {
    return await task;
  } finally {
    inFlightTranscripts.delete(videoId);
  }
}

async function createServer() {
  const app = express();
  app.use(express.json());

  // 1. Polish Bible text proxy (bolls.life)
  app.get('/api/bible/:translation/:bookNr/:chapter', async (req, res) => {
    const translation = String(req.params.translation || 'UBG18').toUpperCase();
    const bookNr = Number.parseInt(String(req.params.bookNr), 10);
    const chapter = Number.parseInt(String(req.params.chapter), 10);

    if (!ALLOWED_TRANSLATIONS.has(translation)) {
      res.status(400).json({ error: 'Nieobsługiwany przekład Biblii.' });
      return;
    }
    if (!Number.isInteger(bookNr) || bookNr < 1 || bookNr > 66) {
      res.status(400).json({ error: 'Nieprawidłowy numer księgi.' });
      return;
    }
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
      res.status(400).json({ error: 'Nieprawidłowy numer rozdziału.' });
      return;
    }

    const cacheKey = `${translation}:${bookNr}:${chapter}`;
    const cached = bibleCache.get(cacheKey);
    if (cached) {
      res.json({ translation, bookNr, chapter, verses: cached });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const upstream = await fetch(
        `https://bolls.life/get-chapter/${translation}/${bookNr}/${chapter}/`,
        { signal: controller.signal }
      );
      clearTimeout(timer);

      if (!upstream.ok) {
        res.status(502).json({ error: 'Nie udało się pobrać tekstu rozdziału ze źródła zewnętrznego.' });
        return;
      }

      const rawVerses = (await upstream.json()) as Array<{ verse: number; text: string }>;
      const verses: BibleVerseDto[] = Array.isArray(rawVerses)
        ? rawVerses
            .filter((v) => v && typeof v.verse === 'number' && typeof v.text === 'string')
            .map((v) => ({
              verse: v.verse,
              text: stripHtmlAndFootnotes(v.text),
            }))
            .filter((v) => v.text.length > 0)
        : [];

      if (verses.length === 0) {
        res.status(404).json({ error: 'Brak tekstu dla wybranego rozdziału.' });
        return;
      }

      bibleCache.set(cacheKey, verses);
      res.json({ translation, bookNr, chapter, verses });
    } catch {
      res.status(502).json({ error: 'Błąd połączenia z serwisem tekstu biblijnego.' });
    }
  });

  // 2. Discover exact Langusta na Palmie chapter reading video + strictly matching related videos
  app.get('/api/youtube/chapter', async (req, res) => {
    const bookName = String(req.query.bookName || '').trim().slice(0, 80);
    const bookAbbr = String(req.query.bookAbbr || '').trim().slice(0, 20);
    const chapter = Number.parseInt(String(req.query.chapter || '1'), 10);
    const overrideVideoId = String(req.query.preferredVideoId || '').trim();

    if (!bookName || !Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
      res.status(400).json({ error: 'Nieprawidłowe parametry wyszukiwania odcinka.' });
      return;
    }

    const padded = String(chapter).padStart(2, '0');
    const primaryQuery = `Langusta na Palmie ${bookName} Rozdział ${padded}`;
    const secondaryQuery = `Langusta na Palmie ${bookName} ${chapter}`;
    const relatedQuery = `Langusta na Palmie "${bookAbbr || bookName} ${chapter}"`;

    const [rawPrimary, rawRelated] = await Promise.all([
      searchYouTubeRaw(primaryQuery),
      searchYouTubeRaw(relatedQuery),
    ]);
    const candidates =
      rawPrimary.length > 0 ? rawPrimary : await searchYouTubeRaw(secondaryQuery);

    const scored = candidates
      .map((v) => ({ ...v, score: scoreChapterCandidate(v, bookName, chapter) }))
      .sort((a, b) => b.score - a.score);

    const bestMatch = scored[0] || null;

    let finalPrimary: YouTubeVideoDto | null = bestMatch;
    if (overrideVideoId && VIDEO_ID_REGEX.test(overrideVideoId)) {
      const found = scored.find((v) => v.videoId === overrideVideoId);
      if (found) {
        finalPrimary = found;
      } else {
        finalPrimary = {
          videoId: overrideVideoId,
          title: `${bookName} || Rozdział ${padded}`,
          channel: 'Langusta na palmie',
          duration: '',
          durationSeconds: 0,
          thumbnail: `https://i.ytimg.com/vi/${overrideVideoId}/hqdefault.jpg`,
          score: 120,
        };
      }
    }

    // Deduplicate and keep ONLY videos that strictly match this exact book + chapter!
    const pool = [...rawRelated, ...scored];
    const seenIds = new Set<string>();
    if (finalPrimary) seenIds.add(finalPrimary.videoId);

    const relatedCandidates: YouTubeVideoDto[] = [];
    for (const v of pool) {
      if (seenIds.has(v.videoId)) continue;
      if (!isStrictlyRelatedToChapter(v, bookName, bookAbbr || bookName, chapter)) continue;
      seenIds.add(v.videoId);
      relatedCandidates.push(v);
      if (relatedCandidates.length >= 4) break;
    }

    res.json({
      primary: finalPrimary,
      related: relatedCandidates,
      searchUrl: `https://www.youtube.com/@Langustanapalmie/search?query=${encodeURIComponent(
        `${bookName} ${padded}`
      )}`,
    });
  });

  // 3. Resolve a curated series query to a real YouTube video from Langusta na Palmie
  app.get('/api/youtube/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (!q) {
      res.status(400).json({ error: 'Brak zapytania.' });
      return;
    }

    const raw = await searchYouTubeRaw(q);
    const scored = raw
      .map((v) => ({ ...v, score: scoreSeriesCandidate(v, q) }))
      .sort((a, b) => b.score - a.score);

    res.json({
      videos: scored.slice(0, 4),
      searchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
    });
  });

  // 4. YouTube timed transcript (cache -> captions fast-path)
  app.get('/api/youtube/transcript/:videoId', async (req, res) => {
    const videoId = String(req.params.videoId || '').trim();
    if (!VIDEO_ID_REGEX.test(videoId)) {
      res.status(400).json({ available: false, segments: [] });
      return;
    }

    const result = await fetchYouTubeTranscript(videoId);
    res.json(result);
  });

  // 5. Generate full verbatim Polish transcript (intro + reading + commentary) via Gemini
  app.post('/api/youtube/transcript/:videoId/generate', async (req, res) => {
    const videoId = String(req.params.videoId || '').trim();
    if (!VIDEO_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Nieprawidłowy identyfikator filmu YouTube.' });
      return;
    }

    try {
      const result = await generateFullTranscriptFromVideo(videoId);
      if (!result.available) {
        res.status(502).json({
          available: false,
          segments: [],
          error: 'Nie udało się wyodrębnić transkrypcji z tego nagrania.',
        });
        return;
      }
      res.json(result);
    } catch (err: any) {
      const status = Number(err?.status || 502);
      const msg = String(err?.message || '');
      console.error(`POST /api/youtube/transcript/${videoId}/generate error:`, status, msg);

      if (msg === 'MISSING_GEMINI_API_KEY' || msg.includes('API_KEY_INVALID') || status === 403) {
        res.status(status === 403 ? 403 : 500).json({
          available: false,
          segments: [],
          error: 'Usługa transkrypcji nie ma dostępu do klucza API po stronie serwera. Sprawdź Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          available: false,
          segments: [],
          error: 'Chwilowy limit zapytań do usługi transkrypcji. Spróbuj ponownie za moment.',
        });
        return;
      }
      if (isRecitationError(err)) {
        res.status(422).json({
          available: false,
          segments: [],
          error: 'Dosłowny tekst czytanego przekładu Biblii jest objęty ochroną praw autorskich. Skorzystaj z zakładki „Tekst Biblii” powyżej.',
        });
        return;
      }
      res.status(502).json({
        available: false,
        segments: [],
        error: 'Nie udało się utworzyć transkrypcji dla tego filmu. Nagranie może być chwilowo niedostępne do przetworzenia.',
      });
    }
  });

  // Mount Vite middleware in development or static dist in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Brak zbudowanej aplikacji.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Serwer Słowo i Langusta działa na porcie ${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Nie udało się uruchomić serwera:', err);
  process.exit(1);
});
